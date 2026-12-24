package notification

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/zitadel/zitadel/backend/v3/instrumentation/logging"
	"github.com/zitadel/zitadel/internal/notification/channels/email"
	"github.com/zitadel/zitadel/internal/query"
	"github.com/zitadel/zitadel/internal/zerrors"
)

const (
	// senderMetadataKey is the key of the organization metadata: {"address":"noreply@example.com","name":"Example"}
	senderMetadataKey   = "asncy.sender"
	senderNameMaxLength = 100
)

type orgMetadataQueries interface {
	GetOrgMetadataByKey(ctx context.Context, shouldTriggerBulk bool, orgID, key string, withOwnerRemoved bool, queries ...query.SearchQuery) (*query.OrgMetadata, error)
}

var (
	errSenderAddress = errors.New("invalid address")
	errSenderName    = errors.New("invalid name")

	senderAddressRgx = regexp.MustCompile(`^[a-z0-9._-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$`)
	// plainNameRgx matches names, which are valid in a header without quotes (atoms of RFC 5322 and spaces).
	plainNameRgx = regexp.MustCompile("^[A-Za-z0-9!#$%&'*+/=?^_`{|}~ -]+$")
)

// OrgSender returns the config with the sender of the organization.
// The sender of the config is kept if the organization has none or an invalid one.
// If the metadata cannot be read, an error is returned, so the email is retried instead of sent with a wrong sender.
func (c *channels) OrgSender(ctx context.Context, config *email.Config, orgID string) (*email.Config, error) {
	if config == nil || config.SMTPConfig == nil || orgID == "" {
		return config, nil
	}
	metadata, err := c.orgMetadata.GetOrgMetadataByKey(ctx, false, orgID, senderMetadataKey, false)
	if zerrors.IsNotFound(err) {
		return config, nil
	}
	if err != nil {
		return nil, err
	}
	address, name, err := parseSender(metadata.Value)
	if err != nil {
		logging.Warn(ctx, "sender of the organization ignored", "orgID", orgID, "err", err)
		return config, nil
	}
	// The config of the runtime provider is shared by all emails and must not be changed.
	smtpConfig := *config.SMTPConfig
	smtpConfig.From = address
	smtpConfig.FromName = name
	orgConfig := *config
	orgConfig.SMTPConfig = &smtpConfig
	return &orgConfig, nil
}

// parseSender validates the metadata. The returned name can be written into the From header.
// The errors do not contain the value.
func parseSender(value []byte) (address, name string, err error) {
	var sender struct {
		Address string `json:"address"`
		Name    string `json:"name"`
	}
	if err := json.Unmarshal(value, &sender); err != nil {
		return "", "", errors.New("invalid json")
	}
	if !senderAddressRgx.MatchString(sender.Address) {
		return "", "", errSenderAddress
	}
	if strings.TrimSpace(sender.Name) == "" || utf8.RuneCountInString(sender.Name) > senderNameMaxLength ||
		strings.ContainsAny(sender.Name, `<>"`) || strings.ContainsFunc(sender.Name, isLineOrControl) {
		return "", "", errSenderName
	}
	return sender.Address, headerName(sender.Name), nil
}

func isLineOrControl(r rune) bool {
	return unicode.IsControl(r) || unicode.In(r, unicode.Zl, unicode.Zp)
}

// headerName quotes ASCII names with special characters like a comma, which would otherwise split the address.
// Other names are encoded when the header is written.
func headerName(name string) string {
	if strings.ContainsFunc(name, func(r rune) bool { return r > unicode.MaxASCII }) {
		return name
	}
	if plainNameRgx.MatchString(name) && !strings.Contains(name, "=?") {
		return name
	}
	return `"` + strings.ReplaceAll(name, `\`, `\\`) + `"`
}
