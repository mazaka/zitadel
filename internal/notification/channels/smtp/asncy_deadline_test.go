package smtp

import (
	"bufio"
	"net"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/zitadel/zitadel/internal/notification/messages"
)

// serve accepts connections until the end of the test and returns the address of the server.
func serve(t *testing.T, handle func(net.Conn)) string {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() { listener.Close() })
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			go func() {
				defer conn.Close()
				handle(conn)
			}()
		}
	}()
	return listener.Addr().String()
}

func shortTimeout(t *testing.T) {
	previous := sessionTimeout
	sessionTimeout = 200 * time.Millisecond
	t.Cleanup(func() { sessionTimeout = previous })
}

// waitClosed reads until the client closes the connection.
func waitClosed(conn net.Conn) {
	buf := make([]byte, 1024)
	for {
		if _, err := conn.Read(buf); err != nil {
			return
		}
	}
}

func TestInitChannel_silentServer(t *testing.T) {
	shortTimeout(t)
	for _, tt := range []struct {
		name     string
		tls      bool
		greeting string
	}{
		{name: "no greeting"},
		{name: "no greeting, tls", tls: true},
		{name: "silent after greeting, starttls", tls: true, greeting: "220 ready\r\n"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			address := serve(t, func(conn net.Conn) {
				_, _ = conn.Write([]byte(tt.greeting))
				waitClosed(conn)
			})
			start := time.Now()
			_, err := InitChannel(&Config{SMTP: SMTP{Host: address}, Tls: tt.tls, From: "from@example.com"})
			require.Error(t, err)
			assert.Less(t, time.Since(start), 5*time.Second)
		})
	}
}

func TestInitChannel_closesConnectionOnError(t *testing.T) {
	closed := make(chan struct{})
	address := serve(t, func(conn net.Conn) {
		reader := bufio.NewReader(conn)
		_, _ = conn.Write([]byte("220 ready\r\n"))
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				close(closed)
				return
			}
			if strings.HasPrefix(line, "EHLO") {
				_, _ = conn.Write([]byte("250-localhost\r\n250 AUTH PLAIN LOGIN\r\n"))
				continue
			}
			_, _ = conn.Write([]byte("535 rejected\r\n"))
		}
	})
	_, err := InitChannel(&Config{
		SMTP: SMTP{Host: address, PlainAuth: &PlainAuthConfig{User: "user", Password: "password"}},
		From: "from@example.com",
	})
	require.Error(t, err)
	select {
	case <-closed:
	case <-time.After(5 * time.Second):
		t.Fatal("connection still open after rejected credentials")
	}
}

// mailServer accepts an email and answers the end of the data and QUIT as given, an empty answer drops the connection.
func mailServer(t *testing.T, dataAnswer, quitAnswer string, accepted *atomic.Int32) string {
	return serve(t, func(conn net.Conn) {
		reader := bufio.NewReader(conn)
		answer := func(text string) bool {
			_, err := conn.Write([]byte(text))
			return text != "" && err == nil
		}
		if !answer("220 ready\r\n") {
			return
		}
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				return
			}
			reply := "250 ok\r\n"
			switch {
			case strings.HasPrefix(line, "DATA"):
				if !answer("354 go ahead\r\n") {
					return
				}
				for line != ".\r\n" {
					if line, err = reader.ReadString('\n'); err != nil {
						return
					}
				}
				accepted.Add(1)
				reply = dataAnswer
			case strings.HasPrefix(line, "QUIT"):
				reply = quitAnswer
			}
			if !answer(reply) {
				return
			}
		}
	})
}

func TestEmail_HandleMessage_silentQuit(t *testing.T) {
	previous := quitTimeout
	quitTimeout = 200 * time.Millisecond
	t.Cleanup(func() { quitTimeout = previous })

	var accepted atomic.Int32
	// a line without its end is no complete answer, the client keeps waiting
	address := mailServer(t, "250 ok\r\n", "221", &accepted)
	channel, err := InitChannel(&Config{SMTP: SMTP{Host: address}, From: "from@example.com"})
	require.NoError(t, err)
	start := time.Now()
	err = channel.HandleMessage(&messages.Email{Recipients: []string{"to@example.com"}, Subject: "subject", Content: "content"})
	require.NoError(t, err)
	assert.Less(t, time.Since(start), 5*time.Second)
	assert.Equal(t, int32(1), accepted.Load())
}

func TestEmail_HandleMessage_acceptedOnce(t *testing.T) {
	for _, tt := range []struct {
		name, data, quit string
		wantErr          bool
	}{
		{name: "sent", data: "250 ok\r\n", quit: "221 bye\r\n"},
		{name: "connection lost after acceptance", data: "250 ok\r\n"},
		{name: "rejected", data: "554 rejected\r\n", quit: "221 bye\r\n", wantErr: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var accepted atomic.Int32
			address := mailServer(t, tt.data, tt.quit, &accepted)
			channel, err := InitChannel(&Config{SMTP: SMTP{Host: address}, From: "from@example.com"})
			require.NoError(t, err)
			err = channel.HandleMessage(&messages.Email{Recipients: []string{"to@example.com"}, Subject: "subject", Content: "content"})
			assert.Equal(t, tt.wantErr, err != nil, "error: %v", err)
			assert.Equal(t, int32(1), accepted.Load())
		})
	}
}
