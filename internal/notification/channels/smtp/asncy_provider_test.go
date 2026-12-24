package smtp

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestProviderConfig_Compile(t *testing.T) {
	tests := []struct {
		name    string
		config  ProviderConfig
		want    *Config
		wantErr bool
	}{
		{name: "not defined"},
		{
			name:    "credentials without host",
			config:  ProviderConfig{User: "user", Password: "s3cret"},
			wantErr: true,
		},
		{
			name:    "host without port",
			config:  ProviderConfig{Host: "smtp.example.com", From: "noreply@example.com"},
			wantErr: true,
		},
		{
			name:    "missing sender",
			config:  ProviderConfig{Host: "smtp.example.com:587"},
			wantErr: true,
		},
		{
			name:    "user without password",
			config:  ProviderConfig{Host: "smtp.example.com:587", From: "noreply@example.com", User: "user", TLS: true},
			wantErr: true,
		},
		{
			name:    "password without user",
			config:  ProviderConfig{Host: "smtp.example.com:587", From: "noreply@example.com", Password: "s3cret", TLS: true},
			wantErr: true,
		},
		{
			name:    "credentials are never sent without tls",
			config:  ProviderConfig{Host: "smtp.example.com:587", From: "noreply@example.com", User: "user", Password: "s3cret"},
			wantErr: true,
		},
		{
			name:   "without credentials",
			config: ProviderConfig{Host: "mailpit:1025", From: "noreply@example.com", FromName: "asncy"},
			want:   &Config{SMTP: SMTP{Host: "mailpit:1025"}, From: "noreply@example.com", FromName: "asncy"},
		},
		{
			name:   "with credentials",
			config: ProviderConfig{Host: "smtp.example.com:587", From: "noreply@example.com", FromName: "asncy", User: "user", Password: "s3cret", TLS: true},
			want: &Config{
				SMTP:     SMTP{Host: "smtp.example.com:587", PlainAuth: &PlainAuthConfig{User: "user", Password: "s3cret"}},
				Tls:      true,
				From:     "noreply@example.com",
				FromName: "asncy",
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.config.Compile()
			if tt.wantErr {
				require.Error(t, err)
				assert.NotContains(t, err.Error(), "s3cret")
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tt.want, got)
		})
	}
}
