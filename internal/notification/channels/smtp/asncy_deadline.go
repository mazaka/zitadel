package smtp

import (
	"crypto/tls"
	"net"
	"net/smtp"
	"time"
)

// sessionTimeout limits a whole SMTP session. A server which accepts the connection but never answers
// would otherwise block a worker forever, and with it the emails of all organizations.
var sessionTimeout = 30 * time.Second

// quitTimeout is short, the email is already accepted and the worker is needed for the next one.
var quitTimeout = 2 * time.Second

func quitWithTimeout(client *smtp.Client) error {
	timer := time.AfterFunc(quitTimeout, func() { client.Close() })
	defer timer.Stop()
	return client.Quit()
}

func dialWithDeadline(address string) (*smtp.Client, error) {
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return nil, err
	}
	deadline := time.Now().Add(sessionTimeout)
	conn, err := (&net.Dialer{Deadline: deadline}).Dial("tcp", address)
	if err != nil {
		return nil, err
	}
	if err := conn.SetDeadline(deadline); err != nil {
		conn.Close()
		return nil, err
	}
	return smtp.NewClient(conn, host)
}

func dialTLSWithDeadline(address string) (*tls.Conn, error) {
	deadline := time.Now().Add(sessionTimeout)
	conn, err := tls.DialWithDialer(&net.Dialer{Deadline: deadline}, "tcp", address, &tls.Config{})
	if err != nil {
		return nil, err
	}
	if err := conn.SetDeadline(deadline); err != nil {
		conn.Close()
		return nil, err
	}
	return conn, nil
}
