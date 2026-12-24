package smtp

import (
	"errors"
	"fmt"
	"net"
)

// ProviderConfig is an SMTP provider defined by the operator in the runtime configuration.
// If Host is set, it replaces the provider stored on the instance, so credentials are neither stored
// in the database nor changeable through the API, and are rotated by a restart.
type ProviderConfig struct {
	// Host must include the port, e.g. smtp.example.com:587
	Host     string
	User     string
	Password string
	TLS      bool
	// From and FromName are the sender of emails to users of organizations without a sender of their own.
	From     string
	FromName string
}

// Compile validates the provider and returns nil if none is defined.
// It is intended to be called on startup to fail fast on an invalid configuration.
// The errors never contain the credentials.
func (c ProviderConfig) Compile() (*Config, error) {
	if c.Host == "" {
		if c.User != "" || c.Password != "" {
			return nil, errors.New("credentials without host")
		}
		return nil, nil
	}
	if host, port, err := net.SplitHostPort(c.Host); err != nil || host == "" || port == "" {
		return nil, fmt.Errorf("host %q must have the form host:port", c.Host)
	}
	if c.From == "" {
		return nil, errors.New("from must be defined")
	}
	if (c.User == "") != (c.Password == "") {
		return nil, errors.New("user and password must be defined together")
	}
	if c.User != "" && !c.TLS {
		return nil, errors.New("credentials require tls")
	}
	config := &Config{
		SMTP:     SMTP{Host: c.Host},
		Tls:      c.TLS,
		From:     c.From,
		FromName: c.FromName,
	}
	if c.User != "" {
		config.SMTP.PlainAuth = &PlainAuthConfig{User: c.User, Password: c.Password}
	}
	return config, nil
}
