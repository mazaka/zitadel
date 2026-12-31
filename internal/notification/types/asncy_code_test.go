package types

import (
	"context"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"golang.org/x/text/language"

	http_util "github.com/zitadel/zitadel/internal/api/http"
	"github.com/zitadel/zitadel/internal/domain"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/i18n"
	"github.com/zitadel/zitadel/internal/notification/channels/email"
	"github.com/zitadel/zitadel/internal/notification/channels/smtp"
	"github.com/zitadel/zitadel/internal/notification/messages"
	"github.com/zitadel/zitadel/internal/query"
)

var hrefRgx = regexp.MustCompile(`href="([^"]*)"`)

func TestSendEmail_codeOnly(t *testing.T) {
	const (
		code        = "K7Q2ZX"
		userID      = "330011223344556677"
		imprint     = "https://example.com/imprint"
		stored      = `<html>{{.Greeting}} {{.Text}} <a href="{{.URL}}">{{.ButtonText}}</a></html>`
		urlTemplate = "https://login.example.com/verify?code={{.Code}}&userId={{.UserID}}"
	)
	user := &query.NotifyUser{
		ID:                userID,
		ResourceOwner:     "org1",
		LastEmail:         "user@example.ch",
		VerifiedEmail:     "user@example.ch",
		PreferredLanguage: language.English,
	}
	send := map[string]func(notify Notify, urlTemplate string) error{
		domain.VerifyEmailMessageType: func(notify Notify, urlTemplate string) error {
			return notify.SendEmailVerificationCode(context.Background(), user, code, urlTemplate, "")
		},
		domain.PasswordResetMessageType: func(notify Notify, urlTemplate string) error {
			return notify.SendPasswordCode(context.Background(), user, code, urlTemplate, "")
		},
		domain.VerifyEmailOTPMessageType: func(notify Notify, urlTemplate string) error {
			return notify.SendOTPEmailCode(context.Background(), urlTemplate, code, time.Minute)
		},
		domain.InviteUserMessageType: func(notify Notify, urlTemplate string) error {
			return notify.SendInviteCode(context.Background(), user, code, "App", urlTemplate, "")
		},
	}
	policies := map[string]*query.LabelPolicy{
		"base branding": {},
		"organization branding": {
			ID:      "org1",
			FontURL: "font.ttf",
			Light:   query.Theme{PrimaryColor: "#112233", BackgroundColor: "#ddeeff", FontColor: "#445566", LogoURL: "logo.png"},
		},
	}
	render := func(t *testing.T, messageType, urlTemplate string, policy *query.LabelPolicy, rule smtp.Rule) string {
		channels := &testChannels{
			emailConfig: &email.Config{
				ProviderConfig: &email.Provider{ID: "smtpProvider"},
				SMTPConfig:     &smtp.Config{SMTP: smtp.SMTP{Host: "smtp.example.com:587"}, From: "noreply@example.com"},
			},
			rule: rule,
		}
		translator := codeTranslator(t, messageType, imprint)
		ctx := http_util.WithDomainContext(context.Background(), &http_util.DomainCtx{InstanceHost: "login.example.com", Protocol: "https"})
		notify := SendEmail(ctx, channels, stored, translator, user, policy, eventstore.EventType("test"), nil)
		require.NoError(t, send[messageType](notify, urlTemplate))
		require.Len(t, channels.messages, 1)
		return channels.messages[0].(*messages.Email).Content
	}

	for _, messageType := range []string{domain.VerifyEmailMessageType, domain.PasswordResetMessageType, domain.VerifyEmailOTPMessageType} {
		for policyName, policy := range policies {
			for _, urlTmpl := range []string{"", urlTemplate} {
				for _, restricted := range []bool{false, true} {
					name := strings.Join([]string{messageType, policyName, "url:" + urlTmpl}, "/")
					if restricted {
						name += "/restricted"
					}
					t.Run(name, func(t *testing.T) {
						rule := smtp.Rule{RuleOptions: smtp.RuleOptions{RestrictCustomHTML: restricted}}
						content := render(t, messageType, urlTmpl, policy, rule)

						assert.Equal(t, 1, strings.Count(content, code))
						assert.Regexp(t, `id="code"[^>]*>`+code+`</div>`, content)
						assert.NotContains(t, content, userID)
						assert.NotContains(t, content, "Button text")
						assert.Contains(t, content, "Enter the code.")
						for _, href := range hrefRgx.FindAllStringSubmatch(content, -1) {
							assert.Equal(t, imprint, href[1])
						}
						if policy.Light.FontColor != "" {
							assert.Contains(t, content, "color:"+policy.Light.FontColor)
							assert.Contains(t, content, "background:"+policy.Light.BackgroundColor)
							assert.Contains(t, content, "org1/logo.png")
						}
					})
				}
			}
		}
	}

	t.Run("invitation keeps the stored template and its link", func(t *testing.T) {
		content := render(t, domain.InviteUserMessageType, urlTemplate, policies["base branding"], smtp.Rule{})
		assert.Contains(t, content, `<a href="https://login.example.com/verify?code=`+code+`&userId=`+userID+`">Button text</a>`)
	})
}

func TestSendEmail_codeMissing(t *testing.T) {
	channels := &testChannels{emailConfig: &email.Config{SMTPConfig: &smtp.Config{}}}
	user := &query.NotifyUser{PreferredLanguage: language.English}
	notify := SendEmail(context.Background(), channels, "", codeTranslator(t, domain.VerifyEmailMessageType, ""), user, &query.LabelPolicy{}, "test", nil)

	assert.Error(t, notify("", nil, domain.VerifyEmailMessageType, true))
	assert.Empty(t, channels.messages)
}

func codeTranslator(t *testing.T, messageType, imprint string) *i18n.Translator {
	translator := i18n.NewNotificationTranslator(language.English, nil)
	require.NoError(t, translator.AddMessages(language.English,
		i18n.Message{ID: messageType + ".Subject", Text: "Subject"},
		i18n.Message{ID: messageType + ".Greeting", Text: "Hello,"},
		i18n.Message{ID: messageType + ".Text", Text: "Enter the code."},
		i18n.Message{ID: messageType + ".ButtonText", Text: "Button text"},
		i18n.Message{ID: messageType + ".Footer", Text: `<a href="` + imprint + `">Imprint</a>`},
	))
	return translator
}
