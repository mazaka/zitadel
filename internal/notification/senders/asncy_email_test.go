package senders

import (
	"context"
	"errors"
	"net"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/zitadel/zitadel/internal/notification/channels/email"
	"github.com/zitadel/zitadel/internal/notification/channels/fs"
	"github.com/zitadel/zitadel/internal/notification/channels/log"
	"github.com/zitadel/zitadel/internal/notification/channels/smtp"
)

func TestEmailChannels_connectionFailed(t *testing.T) {
	// a port, which was just released, refuses the connection
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	host := listener.Addr().String()
	require.NoError(t, listener.Close())

	chain, err := EmailChannels(
		t.Context(),
		&email.Config{SMTPConfig: &smtp.Config{SMTP: smtp.SMTP{Host: host}, From: "noreply@example.com"}},
		func(context.Context) (*fs.Config, error) { return nil, errors.New("not configured") },
		func(context.Context) (*log.Config, error) { return nil, errors.New("not configured") },
		"success", "failure",
	)
	require.Error(t, err)
	assert.Nil(t, chain)
}
