package handlers

import (
	"bytes"
	"context"
	"slices"
	"time"

	"github.com/zitadel/zitadel/internal/crypto"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/repository/notification"
	"github.com/zitadel/zitadel/internal/repository/session"
	"github.com/zitadel/zitadel/internal/repository/user"
)

// codeEvents are the events adding a code of the same kind and the further events invalidating it.
type codeEvents struct {
	added       []eventstore.EventType
	invalidated []eventstore.EventType
	// parallel codes are valid side by side, a newer one does not replace the older
	parallel bool
}

var allCodeEvents = []codeEvents{
	{
		added:       []eventstore.EventType{user.UserV1InitialCodeAddedType, user.HumanInitialCodeAddedType},
		invalidated: []eventstore.EventType{user.UserV1InitializedCheckSucceededType, user.HumanInitializedCheckSucceededType},
	},
	{
		added: []eventstore.EventType{user.UserV1EmailCodeAddedType, user.HumanEmailCodeAddedType},
		invalidated: []eventstore.EventType{
			user.UserV1EmailChangedType, user.HumanEmailChangedType,
			user.UserV1EmailVerifiedType, user.HumanEmailVerifiedType,
		},
	},
	{
		added:       []eventstore.EventType{user.UserV1PasswordCodeAddedType, user.HumanPasswordCodeAddedType},
		invalidated: []eventstore.EventType{user.UserV1PasswordChangedType, user.HumanPasswordChangedType},
	},
	{
		added: []eventstore.EventType{user.UserV1PhoneCodeAddedType, user.HumanPhoneCodeAddedType},
		invalidated: []eventstore.EventType{
			user.UserV1PhoneChangedType, user.HumanPhoneChangedType,
			user.UserV1PhoneVerifiedType, user.HumanPhoneVerifiedType,
		},
	},
	{
		added: []eventstore.EventType{user.HumanInviteCodeAddedType},
		invalidated: []eventstore.EventType{
			user.HumanInviteCheckSucceededType,
			user.UserV1EmailVerifiedType, user.HumanEmailVerifiedType,
		},
	},
	{
		added:       []eventstore.EventType{user.HumanOTPEmailCodeAddedType},
		invalidated: []eventstore.EventType{user.HumanOTPEmailCheckSucceededType},
	},
	{
		added:       []eventstore.EventType{user.HumanOTPSMSCodeAddedType},
		invalidated: []eventstore.EventType{user.HumanOTPSMSCheckSucceededType},
	},
	{
		added:       []eventstore.EventType{session.OTPEmailChallengedType},
		invalidated: []eventstore.EventType{session.OTPEmailCheckedType},
	},
	{
		added:       []eventstore.EventType{session.OTPSMSChallengedType},
		invalidated: []eventstore.EventType{session.OTPSMSCheckedType},
	},
	{
		added:    []eventstore.EventType{user.HumanPasswordlessInitCodeRequestedType},
		parallel: true,
	},
}

// codeOutdated states if the code of a queued notification is no longer valid.
// A retried notification would otherwise arrive after, and be mistaken for, the one with the valid code.
func (n *NotificationQueries) codeOutdated(ctx context.Context, request *notification.Request, now time.Time) (bool, error) {
	if request.Code == nil {
		return false, nil
	}
	i := slices.IndexFunc(allCodeEvents, func(kind codeEvents) bool {
		return slices.Contains(kind.added, request.EventType)
	})
	if i < 0 {
		return false, nil
	}
	kind := allCodeEvents[i]

	events, err := n.es.Filter(ctx, eventstore.NewSearchQueryBuilder(eventstore.ColumnsEvent).
		InstanceID(request.Aggregate.InstanceID).
		AddQuery().
		AggregateTypes(request.Aggregate.Type).
		AggregateIDs(request.Aggregate.ID).
		EventTypes(slices.Concat(kind.added, kind.invalidated)...).
		Builder())
	if err != nil {
		return false, err
	}

	// The request does not state the event it was created from, but the encrypted code is unique.
	own := slices.IndexFunc(events, func(event eventstore.Event) bool {
		return slices.Contains(kind.added, event.Type()) && isCodeOf(event, request.Code)
	})
	if own < 0 {
		return false, nil
	}
	if request.CodeExpiry > 0 && events[own].CreatedAt().Add(request.CodeExpiry).Before(now) {
		return true, nil
	}
	return !kind.parallel && own < len(events)-1, nil
}

func isCodeOf(event eventstore.Event, code *crypto.CryptoValue) bool {
	var payload struct {
		Code *crypto.CryptoValue `json:"code"`
	}
	if err := event.Unmarshal(&payload); err != nil || payload.Code == nil {
		return false
	}
	return payload.Code.KeyID == code.KeyID && bytes.Equal(payload.Code.Crypted, code.Crypted)
}
