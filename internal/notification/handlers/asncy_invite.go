package handlers

import (
	"context"
	"regexp"
	"strings"

	"github.com/zitadel/zitadel/internal/query"
)

const (
	applicationNameArg = "ApplicationName"
	privacyLinkArg     = "PrivacyLink"
	imprintLinkArg     = "ImprintLink"
)

// OrgQueries are the queries for the values of an organization stated in invitation emails.
type OrgQueries interface {
	OrgByID(ctx context.Context, id string) (*query.Org, error)
	PrivacyPolicyByOrg(ctx context.Context, shouldTriggerBulk bool, orgID string, withOwnerRemoved bool) (*query.PrivacyPolicy, error)
}

var (
	langRgx = regexp.MustCompile(`\{\{\s*\.Lang\s*\}\}`)
	// The email is rendered twice, so an action within an argument would be executed.
	actionRgx = regexp.MustCompile(`\{\{+`)
	// The email is unescaped before it is sent, so quotes and brackets could end the attribute of the link.
	linkReplacer = strings.NewReplacer(`"`, "%22", "'", "%27", "<", "%3C", ">", "%3E", "{", "%7B", "}", "%7D")
)

// inviteArgs returns the name and the legal links of the organization the user is invited to.
// An error is returned if they cannot be read, so the email is retried instead of sent with wrong values.
func inviteArgs(ctx context.Context, queries OrgQueries, orgID, lang string) (map[string]any, error) {
	org, err := queries.OrgByID(ctx, orgID)
	if err != nil {
		return nil, err
	}
	policy, err := queries.PrivacyPolicyByOrg(ctx, false, orgID, false)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		applicationNameArg: actionRgx.ReplaceAllString(org.Name, "{"),
		privacyLinkArg:     legalLink(policy.PrivacyLink, lang),
		imprintLinkArg:     legalLink(policy.CustomLink, lang),
	}, nil
}

func legalLink(link, lang string) string {
	return linkReplacer.Replace(langRgx.ReplaceAllLiteralString(link, lang))
}
