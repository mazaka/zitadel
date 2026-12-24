package notification

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"sync"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/zitadel/zitadel/internal/notification/channels/email"
	"github.com/zitadel/zitadel/internal/notification/channels/smtp"
	"github.com/zitadel/zitadel/internal/notification/channels/webhook"
	"github.com/zitadel/zitadel/internal/notification/messages"
	"github.com/zitadel/zitadel/internal/query"
	"github.com/zitadel/zitadel/internal/zerrors"
)

type testOrgMetadata struct {
	values map[string]string
	err    error
}

func (m *testOrgMetadata) GetOrgMetadataByKey(_ context.Context, _ bool, orgID, key string, _ bool, _ ...query.SearchQuery) (*query.OrgMetadata, error) {
	if m.err != nil {
		return nil, m.err
	}
	value, ok := m.values[orgID]
	if !ok || key != "asncy.sender" {
		return nil, zerrors.ThrowNotFound(nil, "TEST-1", "not found")
	}
	return &query.OrgMetadata{Value: []byte(value)}, nil
}

func newTestSMTPConfig() *email.Config {
	return &email.Config{
		ProviderConfig: &email.Provider{ID: "runtime"},
		SMTPConfig: &smtp.Config{
			SMTP:     smtp.SMTP{Host: "smtp.example.com:587"},
			From:     "noreply@auth.example.com",
			FromName: "asncy",
		},
	}
}

func Test_channels_OrgSender(t *testing.T) {
	errDatabase := errors.New("connection lost")
	tests := []struct {
		name        string
		orgID       string
		metadata    *testOrgMetadata
		wantAddress string
		wantName    string
		wantErr     error
	}{
		{
			name:        "sender of the organization",
			orgID:       "org1",
			metadata:    &testOrgMetadata{values: map[string]string{"org1": `{"address":"noreply@a.auth.example.com","name":"Org A"}`}},
			wantAddress: "noreply@a.auth.example.com",
			wantName:    "Org A",
		},
		{
			name:        "organization without sender",
			orgID:       "org2",
			metadata:    &testOrgMetadata{values: map[string]string{"org1": `{"address":"noreply@a.auth.example.com","name":"Org A"}`}},
			wantAddress: "noreply@auth.example.com",
			wantName:    "asncy",
		},
		{
			name:        "no organization",
			metadata:    &testOrgMetadata{err: errDatabase},
			wantAddress: "noreply@auth.example.com",
			wantName:    "asncy",
		},
		{
			name:        "invalid sender",
			orgID:       "org1",
			metadata:    &testOrgMetadata{values: map[string]string{"org1": `{"address":"noreply@a.auth.example.com\r\nBcc: x@example.com","name":"Org A"}`}},
			wantAddress: "noreply@auth.example.com",
			wantName:    "asncy",
		},
		{
			name:     "metadata not readable, retried",
			orgID:    "org1",
			metadata: &testOrgMetadata{err: errDatabase},
			wantErr:  errDatabase,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			config := newTestSMTPConfig()
			got, err := (&channels{orgMetadata: tt.metadata}).OrgSender(t.Context(), config, tt.orgID)
			require.ErrorIs(t, err, tt.wantErr)
			assert.Equal(t, newTestSMTPConfig(), config, "the shared config must not be changed")
			if tt.wantErr != nil {
				assert.Nil(t, got)
				return
			}
			want := newTestSMTPConfig()
			want.SMTPConfig.From = tt.wantAddress
			want.SMTPConfig.FromName = tt.wantName
			assert.Equal(t, want, got)
		})
	}
}

func Test_channels_OrgSender_webhook(t *testing.T) {
	config := &email.Config{WebhookConfig: &webhook.Config{CallURL: "https://relay.example.com"}}
	got, err := (&channels{orgMetadata: &testOrgMetadata{err: errors.New("not expected")}}).OrgSender(t.Context(), config, "org1")
	require.NoError(t, err)
	assert.Same(t, config, got)
}

func Test_channels_OrgSender_parallel(t *testing.T) {
	values := make(map[string]string)
	for i := range 20 {
		values[fmt.Sprintf("org%d", i)] = fmt.Sprintf(`{"address":"noreply@c%d.example.com","name":"Org %d"}`, i, i)
	}
	config := newTestSMTPConfig()
	c := &channels{orgMetadata: &testOrgMetadata{values: values}}
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			got, err := c.OrgSender(t.Context(), config, fmt.Sprintf("org%d", i))
			if assert.NoError(t, err) {
				assert.Equal(t, fmt.Sprintf("noreply@c%d.example.com", i), got.SMTPConfig.From)
				assert.Equal(t, fmt.Sprintf("Org %d", i), got.SMTPConfig.FromName)
			}
		})
	}
	wg.Wait()
	assert.Equal(t, newTestSMTPConfig(), config)
}

func Test_channels_EmailConfig_runtime(t *testing.T) {
	runtime := newTestSMTPConfig().SMTPConfig
	// without queries any access to the provider of the instance would panic
	got, err := (&channels{runtimeSMTP: runtime}).EmailConfig(t.Context())
	require.NoError(t, err)
	assert.Equal(t, runtime, got.SMTPConfig)
	assert.Nil(t, got.WebhookConfig)
	assert.NotEmpty(t, got.ProviderConfig.ID)
}

func Test_parseSender(t *testing.T) {
	const address = "noreply@verein.example"
	tests := []struct {
		name  string
		value string
		// wantName is the name a mail client shows
		wantName string
		wantErr  bool
	}{
		{name: "plain", value: `{"address":"noreply@verein.example","name":"Verein"}`, wantName: "Verein"},
		{name: "umlauts", value: `{"address":"noreply@verein.example","name":"Müller & Söhne, Köln"}`, wantName: "Müller & Söhne, Köln"},
		{name: "vietnamese", value: `{"address":"noreply@verein.example","name":"Cộng đồng Việt"}`, wantName: "Cộng đồng Việt"},
		{name: "comma", value: `{"address":"noreply@verein.example","name":"Verein, Berlin"}`, wantName: "Verein, Berlin"},
		{name: "brackets and dot", value: `{"address":"noreply@verein.example","name":"Verein (Berlin) e.V."}`, wantName: "Verein (Berlin) e.V."},
		{name: "address as name", value: `{"address":"noreply@verein.example","name":"info@bank.example"}`, wantName: "info@bank.example"},
		{name: "backslash", value: `{"address":"noreply@verein.example","name":"a\\b,"}`, wantName: `a\b,`},
		{name: "longest name", value: `{"address":"noreply@verein.example","name":"` + strings.Repeat("ü", 100) + `"}`, wantName: strings.Repeat("ü", 100)},
		{name: "name too long", value: `{"address":"noreply@verein.example","name":"` + strings.Repeat("ü", 101) + `"}`, wantErr: true},
		{name: "empty name", value: `{"address":"noreply@verein.example","name":" "}`, wantErr: true},
		{name: "missing name", value: `{"address":"noreply@verein.example"}`, wantErr: true},
		{name: "line break in name", value: `{"address":"noreply@verein.example","name":"a\r\nBcc: x@example.com"}`, wantErr: true},
		{name: "unicode line separator in name", value: `{"address":"noreply@verein.example","name":"a\u2028b"}`, wantErr: true},
		{name: "angle brackets in name", value: `{"address":"noreply@verein.example","name":"a <x@example.com>"}`, wantErr: true},
		{name: "quote in name", value: `{"address":"noreply@verein.example","name":"a\" b"}`, wantErr: true},
		{name: "missing address", value: `{"name":"Verein"}`, wantErr: true},
		{name: "address with name", value: `{"address":"X <noreply@verein.example>","name":"Verein"}`, wantErr: true},
		{name: "two addresses", value: `{"address":"noreply@verein.example,x@example.com","name":"Verein"}`, wantErr: true},
		{name: "trailing line break in address", value: `{"address":"noreply@verein.example\n","name":"Verein"}`, wantErr: true},
		{name: "domain without dot", value: `{"address":"noreply@verein","name":"Verein"}`, wantErr: true},
		{name: "no json", value: `noreply@verein.example`, wantErr: true},
		{name: "empty", value: ``, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gotAddress, gotName, err := parseSender([]byte(tt.value))
			if tt.wantErr {
				require.Error(t, err)
				assert.NotContains(t, err.Error(), "verein")
				return
			}
			require.NoError(t, err)

			content, err := (&messages.Email{
				Recipients: []string{"user@example.com"}, SenderEmail: gotAddress, SenderName: gotName, Subject: "s", Content: "c",
			}).GetContent()
			require.NoError(t, err)
			message, err := mail.ReadMessage(strings.NewReader(content))
			require.NoError(t, err)
			from, err := message.Header.AddressList("From")
			require.NoError(t, err)
			assert.Equal(t, []*mail.Address{{Name: tt.wantName, Address: address}}, from)
			assert.Empty(t, message.Header.Get("Reply-To"))
			assert.Empty(t, message.Header.Get("Bcc"))
		})
	}
}
