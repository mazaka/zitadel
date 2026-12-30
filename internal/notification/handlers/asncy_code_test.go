package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/zitadel/zitadel/internal/crypto"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/eventstore/repository"
	es_repo_mock "github.com/zitadel/zitadel/internal/eventstore/repository/mock"
	"github.com/zitadel/zitadel/internal/repository/notification"
	"github.com/zitadel/zitadel/internal/repository/session"
	"github.com/zitadel/zitadel/internal/repository/user"
)

func testCode(value string) *crypto.CryptoValue {
	return &crypto.CryptoValue{CryptoType: crypto.TypeEncryption, Algorithm: "enc", KeyID: "id", Crypted: []byte(value)}
}

func TestNotificationQueries_codeOutdated(t *testing.T) {
	now := time.Now()
	event := func(typ eventstore.EventType, age time.Duration, code string) eventstore.Event {
		e := &repository.Event{Typ: typ, CreationDate: now.Add(-age), InstanceID: instanceID, AggregateID: userID, AggregateType: user.AggregateType}
		if code != "" {
			data, err := json.Marshal(map[string]any{"code": testCode(code)})
			require.NoError(t, err)
			e.Data = data
		}
		return e
	}
	tests := []struct {
		name      string
		eventType eventstore.EventType
		events    []eventstore.Event
		want      bool
	}{
		{
			name:      "current code",
			eventType: user.HumanEmailCodeAddedType,
			events: []eventstore.Event{
				event(user.HumanEmailChangedType, 3*time.Minute, ""),
				event(user.HumanEmailCodeAddedType, 2*time.Minute, "older"),
				event(user.HumanEmailCodeAddedType, time.Minute, "own"),
			},
		},
		{
			name:      "newer code",
			eventType: user.HumanEmailCodeAddedType,
			events: []eventstore.Event{
				event(user.HumanEmailCodeAddedType, time.Minute, "own"),
				event(user.HumanEmailCodeAddedType, 0, "newer"),
			},
			want: true,
		},
		{
			name:      "email verified",
			eventType: user.HumanEmailCodeAddedType,
			events: []eventstore.Event{
				event(user.HumanEmailCodeAddedType, time.Minute, "own"),
				event(user.HumanEmailVerifiedType, 0, ""),
			},
			want: true,
		},
		{
			name:      "password changed",
			eventType: user.HumanPasswordCodeAddedType,
			events: []eventstore.Event{
				event(user.HumanPasswordCodeAddedType, time.Minute, "own"),
				event(user.HumanPasswordChangedType, 0, ""),
			},
			want: true,
		},
		{
			name:      "newer invite",
			eventType: user.HumanInviteCodeAddedType,
			events: []eventstore.Event{
				event(user.HumanInviteCodeAddedType, time.Minute, "own"),
				event(user.HumanInviteCodeAddedType, 0, "newer"),
			},
			want: true,
		},
		{
			name:      "newer session challenge",
			eventType: session.OTPEmailChallengedType,
			events: []eventstore.Event{
				event(session.OTPEmailChallengedType, time.Minute, "own"),
				event(session.OTPEmailChallengedType, 0, "newer"),
			},
			want: true,
		},
		{
			name:      "expired",
			eventType: user.HumanEmailCodeAddedType,
			events:    []eventstore.Event{event(user.HumanEmailCodeAddedType, 11*time.Minute, "own")},
			want:      true,
		},
		{
			name:      "passkey codes are valid side by side",
			eventType: user.HumanPasswordlessInitCodeRequestedType,
			events: []eventstore.Event{
				event(user.HumanPasswordlessInitCodeRequestedType, time.Minute, "own"),
				event(user.HumanPasswordlessInitCodeRequestedType, 0, "newer"),
			},
		},
		{
			name:      "own event unknown, sent",
			eventType: user.HumanEmailCodeAddedType,
			events:    []eventstore.Event{event(user.HumanEmailCodeAddedType, time.Minute, "other")},
		},
	}
	request := func(eventType eventstore.EventType) *notification.Request {
		return &notification.Request{
			Aggregate:  &eventstore.Aggregate{InstanceID: instanceID, ID: userID, ResourceOwner: orgID, Type: user.AggregateType},
			EventType:  eventType,
			Code:       testCode("own"),
			CodeExpiry: 10 * time.Minute,
		}
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			queries := &NotificationQueries{es: eventstore.NewEventstore(&eventstore.Config{
				Querier: es_repo_mock.NewRepo(t).ExpectFilterEvents(tt.events...).MockQuerier,
			})}
			got, err := queries.codeOutdated(t.Context(), request(tt.eventType), now)
			require.NoError(t, err)
			assert.Equal(t, tt.want, got)
		})
	}

	t.Run("no code, no query", func(t *testing.T) {
		queries := &NotificationQueries{es: eventstore.NewEventstore(&eventstore.Config{Querier: es_repo_mock.NewRepo(t).MockQuerier})}
		withoutCode := request(user.HumanPasswordChangedType)
		withoutCode.Code = nil
		got, err := queries.codeOutdated(t.Context(), withoutCode, now)
		require.NoError(t, err)
		assert.False(t, got)
	})
	t.Run("events not readable", func(t *testing.T) {
		errRead := errors.New("read failed")
		queries := &NotificationQueries{es: eventstore.NewEventstore(&eventstore.Config{
			Querier: es_repo_mock.NewRepo(t).ExpectFilterEventsError(errRead).MockQuerier,
		})}
		_, err := queries.codeOutdated(t.Context(), request(user.HumanEmailCodeAddedType), now)
		assert.ErrorIs(t, err, errRead)
	})
}

func TestNotificationWorker_Work_codeOutdated(t *testing.T) {
	errRead := errors.New("read failed")
	job := &river.Job[*notification.Request]{
		JobRow: &rivertype.JobRow{CreatedAt: time.Now()},
		Args:   &notification.Request{Aggregate: &eventstore.Aggregate{InstanceID: instanceID, ID: userID}},
	}
	for _, tt := range []struct {
		name     string
		outdated bool
		err      error
	}{
		{name: "skipped without sending", outdated: true},
		{name: "not readable, retried", err: errRead},
	} {
		t.Run(tt.name, func(t *testing.T) {
			// queries and channels are not set: any attempt to send would panic
			worker := &NotificationWorker{
				config: WorkerConfig{MaxTtl: time.Minute},
				now:    time.Now,
				codeOutdated: func(context.Context, *notification.Request, time.Time) (bool, error) {
					return tt.outdated, tt.err
				},
			}
			err := worker.Work(t.Context(), job)
			assert.ErrorIs(t, err, tt.err)
			assert.NotErrorIs(t, err, new(river.JobCancelError))
		})
	}
	assert.NotNil(t, NewNotificationWorker(WorkerConfig{}, nil, new(NotificationQueries), nil, nil).codeOutdated)
}
