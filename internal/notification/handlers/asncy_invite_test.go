package handlers

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/mock/gomock"

	"github.com/zitadel/zitadel/internal/api/authz"
	"github.com/zitadel/zitadel/internal/domain"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/notification/handlers/mock"
	"github.com/zitadel/zitadel/internal/notification/messages"
	"github.com/zitadel/zitadel/internal/query"
	"github.com/zitadel/zitadel/internal/repository/notification"
	"github.com/zitadel/zitadel/internal/repository/user"
)

type testOrgQueries struct {
	name      string
	policy    query.PrivacyPolicy
	orgErr    error
	policyErr error
	orgIDs    []string
}

func (q *testOrgQueries) OrgByID(_ context.Context, id string) (*query.Org, error) {
	q.orgIDs = append(q.orgIDs, id)
	return &query.Org{Name: q.name}, q.orgErr
}

func (q *testOrgQueries) PrivacyPolicyByOrg(_ context.Context, _ bool, id string, _ bool) (*query.PrivacyPolicy, error) {
	q.orgIDs = append(q.orgIDs, id)
	return &q.policy, q.policyErr
}

func Test_inviteArgs(t *testing.T) {
	readErr := errors.New("read")
	tests := []struct {
		name    string
		queries testOrgQueries
		want    map[string]any
		wantErr error
	}{
		{
			name: "language is replaced",
			queries: testOrgQueries{
				name:   "Demo",
				policy: query.PrivacyPolicy{PrivacyLink: "https://a.example/{{.Lang}}/p", CustomLink: "https://a.example/{{ .Lang }}/i?a=1&b=2"},
			},
			want: map[string]any{"ApplicationName": "Demo", "PrivacyLink": "https://a.example/de/p", "ImprintLink": "https://a.example/de/i?a=1&b=2"},
		},
		{
			name: "no template actions, links stay within the attribute",
			queries: testOrgQueries{
				name:   "A & B {{{.Code}}",
				policy: query.PrivacyPolicy{PrivacyLink: `https://a.example/"><b>`, CustomLink: "https://a.example/{{.Code}}"},
			},
			want: map[string]any{"ApplicationName": "A & B {.Code}}", "PrivacyLink": "https://a.example/%22%3E%3Cb%3E", "ImprintLink": "https://a.example/%7B%7B.Code%7D%7D"},
		},
		{name: "organization not readable", queries: testOrgQueries{orgErr: readErr}, wantErr: readErr},
		{name: "policy not readable", queries: testOrgQueries{policyErr: readErr}, wantErr: readErr},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := inviteArgs(context.Background(), &tt.queries, orgID, "de")
			require.ErrorIs(t, err, tt.wantErr)
			assert.Equal(t, tt.want, got)
			for _, id := range tt.queries.orgIDs {
				assert.Equal(t, orgID, id)
			}
		})
	}
}

func TestNotificationWorker_inviteStatesOrganization(t *testing.T) {
	tests := []struct {
		name    string
		queries *testOrgQueries
		subject string
		content string
	}{
		{name: "name of the organization replaces the one of the caller", queries: &testOrgQueries{name: "A & B"}, subject: "Invitation to A & B", content: "Invitation to A &amp; B"},
		{name: "not readable, retried", queries: &testOrgQueries{orgErr: errors.New("read")}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			queries := mock.NewMockQueries(ctrl)
			commands := mock.NewMockCommands(ctrl)
			codeAlg, code := cryptoValue(t, ctrl, "testcode")
			expectTemplateWithNotifyUserQueries(queries, "{{.Subject}}")
			var want wantWorker
			if tt.subject != "" {
				want.message = &messages.Email{
					Recipients: []string{lastEmail}, Subject: tt.subject, Content: tt.content, TriggeringEventType: user.HumanInviteCodeAddedType,
				}
				commands.EXPECT().InviteCodeSent(gomock.Any(), userID, orgID, gomock.Any()).Return(nil)
			}
			worker := newNotificationWorker(t, ctrl, queries, fieldsWorker{queries: queries, commands: commands, userDataCrypto: codeAlg, now: time.Now}, want)
			worker.orgQueries = tt.queries
			err := worker.Work(authz.WithInstanceID(context.Background(), instanceID), &river.Job[*notification.Request]{
				JobRow: &rivertype.JobRow{CreatedAt: time.Now()},
				Args: &notification.Request{
					Aggregate:                     &eventstore.Aggregate{InstanceID: instanceID, ID: userID, ResourceOwner: orgID},
					UserID:                        userID,
					UserResourceOwner:             orgID,
					TriggeredAtOrigin:             eventOrigin,
					EventType:                     user.HumanInviteCodeAddedType,
					MessageType:                   domain.InviteUserMessageType,
					NotificationType:              domain.NotificationTypeEmail,
					URLTemplate:                   eventOrigin,
					Code:                          code,
					UnverifiedNotificationChannel: true,
					Args:                          &domain.NotificationArguments{ApplicationName: "APP"},
				},
			})
			if tt.subject != "" {
				require.NoError(t, err)
				return
			}
			require.Error(t, err)
			assert.NotErrorIs(t, err, new(river.JobCancelError))
		})
	}
}
