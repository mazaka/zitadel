package handlers

import (
	"fmt"
	"strings"

	"go.uber.org/mock/gomock"

	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/notification/messages"
	"github.com/zitadel/zitadel/internal/repository/session"
	"github.com/zitadel/zitadel/internal/repository/user"
)

// emailMatcher compares the email with the expected one. Emails that state a code ignore the stored
// template: they contain the code and the expected logo, but not the expected link.
func emailMatcher(event eventstore.Event, want *messages.Email) gomock.Matcher {
	switch event.(type) {
	case *user.HumanEmailCodeAddedEvent, *user.HumanPasswordCodeAddedEvent, *session.OTPEmailChallengedEvent:
		return codeEmailMatcher{want: want}
	default:
		return gomock.Eq(want)
	}
}

type codeEmailMatcher struct {
	want *messages.Email
}

func (m codeEmailMatcher) Matches(x any) bool {
	got, ok := x.(*messages.Email)
	if !ok || !strings.Contains(got.Content, ">testcode</div>") {
		return false
	}
	isLogo := strings.HasSuffix(m.want.Content, logoURL)
	if strings.Contains(got.Content, m.want.Content) != isLogo {
		return false
	}
	withoutContent := *got
	withoutContent.Content = m.want.Content
	return gomock.Eq(m.want).Matches(&withoutContent)
}

func (m codeEmailMatcher) String() string {
	return fmt.Sprintf("states the code without a link, otherwise %v", m.want)
}
