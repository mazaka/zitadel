package handlers

import (
	"context"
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
	es_repo_mock "github.com/zitadel/zitadel/internal/eventstore/repository/mock"
	"github.com/zitadel/zitadel/internal/notification/handlers/mock"
	"github.com/zitadel/zitadel/internal/notification/messages"
	"github.com/zitadel/zitadel/internal/notification/senders"
	"github.com/zitadel/zitadel/internal/repository/notification"
	"github.com/zitadel/zitadel/internal/repository/user"
)

func TestNotificationWorker_Work_sentAfterJobTimeout(t *testing.T) {
	ctrl := gomock.NewController(t)
	queries := mock.NewMockQueries(ctrl)
	commands := mock.NewMockCommands(ctrl)
	codeAlg, code := cryptoValue(t, ctrl, "testcode")
	expectTemplateWithNotifyUserQueries(queries, "content")
	commands.EXPECT().InviteCodeSent(gomock.Any(), userID, orgID, gomock.Any()).
		DoAndReturn(func(ctx context.Context, _, _ string, _ senders.DeliveryInfo) error {
			assert.NoError(t, ctx.Err())
			deadline, limited := ctx.Deadline()
			assert.True(t, limited)
			// default of TransactionDuration
			assert.Greater(t, time.Until(deadline), 10*time.Second)
			assert.Equal(t, instanceID, authz.GetInstance(ctx).InstanceID())
			assert.Equal(t, NotifyUserID, authz.GetCtxData(ctx).UserID)
			return nil
		})
	worker := newNotificationWorker(t, ctrl, queries, fieldsWorker{
		queries:        queries,
		commands:       commands,
		es:             eventstore.NewEventstore(&eventstore.Config{Querier: es_repo_mock.NewRepo(t).MockQuerier}),
		userDataCrypto: codeAlg,
		now:            time.Now,
	}, wantWorker{message: &messages.Email{
		Recipients:          []string{lastEmail},
		Subject:             "Invitation to APP",
		Content:             "content",
		TriggeringEventType: user.HumanInviteCodeAddedType,
	}})

	// the mocks ignore the context, so an expired one reaches the end of the job
	ctx, cancel := context.WithCancel(authz.WithInstanceID(context.Background(), instanceID))
	cancel()
	require.NoError(t, worker.Work(ctx, &river.Job[*notification.Request]{
		JobRow: &rivertype.JobRow{CreatedAt: time.Now()},
		Args: &notification.Request{
			Aggregate:                     &eventstore.Aggregate{InstanceID: instanceID, ID: userID, ResourceOwner: orgID},
			UserID:                        userID,
			UserResourceOwner:             orgID,
			TriggeredAtOrigin:             eventOrigin,
			EventType:                     user.HumanInviteCodeAddedType,
			MessageType:                   domain.InviteUserMessageType,
			NotificationType:              domain.NotificationTypeEmail,
			CodeExpiry:                    time.Hour,
			Code:                          code,
			UnverifiedNotificationChannel: true,
			Args:                          &domain.NotificationArguments{ApplicationName: "APP"},
		},
	}))
}
