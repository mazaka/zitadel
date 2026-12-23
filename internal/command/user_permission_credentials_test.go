package command

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/zitadel/zitadel/internal/api/authz"
	"github.com/zitadel/zitadel/internal/domain"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/eventstore/repository"
	"github.com/zitadel/zitadel/internal/zerrors"
)

func TestCommands_CheckPermissionUserCredentials(t *testing.T) {
	// Caller user1 sends org1 as request org; targets live in org1 or org2.
	ctx := authz.NewMockContext("instanceID", "org1", "user1")
	filterErr := errors.New("filter error")
	userEvent := func(userID, resourceOwner string) *repository.Event {
		return &repository.Event{
			AggregateID:   userID,
			AggregateType: "user",
			ResourceOwner: sql.NullString{String: resourceOwner, Valid: true},
		}
	}
	denied := func(t *testing.T, err error) {
		t.Helper()
		require.Error(t, err)
		assert.True(t, zerrors.IsPermissionDenied(err))
		zErr, ok := zerrors.AsZitadelError(err)
		require.True(t, ok)
		assert.Equal(t, "COMMAND-cRd7q", zErr.ID)
		assert.Equal(t, "Errors.PermissionDenied", zErr.Message)
		assert.Nil(t, zErr.Parent)
	}

	tests := []struct {
		name            string
		userID          string
		eventstore      func(*testing.T) *eventstore.Eventstore
		permissionCheck func(*testing.T) domain.PermissionCheck
		assertErr       func(*testing.T, error)
	}{
		{
			name:   "empty user id is left to the command",
			userID: "",
		},
		{
			name:   "own user, allowed without permission check",
			userID: "user1",
		},
		{
			name:       "user.write in target org, allowed",
			userID:     "user2",
			eventstore: expectEventstore(expectFilter(userEvent("user2", "org2"))),
			permissionCheck: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite, resourceOwner: "org2", resourceID: "user2",
			}),
		},
		{
			name:       "same org without user.write, denied",
			userID:     "user2",
			eventstore: expectEventstore(expectFilter(userEvent("user2", "org1"))),
			permissionCheck: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite, resourceOwner: "org1", resourceID: "user2",
				err: zerrors.ThrowPermissionDenied(nil, "AUTHZ-HKJD33", "Errors.PermissionDenied"),
			}),
			assertErr: denied,
		},
		{
			name:       "other org, checked against the target org instead of the request org, denied",
			userID:     "user3",
			eventstore: expectEventstore(expectFilter(userEvent("user3", "org2"))),
			permissionCheck: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite, resourceOwner: "org2", resourceID: "user3",
				err: zerrors.ThrowNotFound(nil, "AUTHZ-cdgFk", "membership not found"),
			}),
			assertErr: denied,
		},
		{
			name:       "removed user or service account without permission, denied",
			userID:     "user4",
			eventstore: expectEventstore(expectFilter(userEvent("user4", "org2"))),
			permissionCheck: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite, resourceOwner: "org2", resourceID: "user4",
				err: zerrors.ThrowPermissionDenied(nil, "AUTH-AWfge", "No matching permissions found"),
			}),
			assertErr: denied,
		},
		{
			name:       "unknown user, same answer as denied",
			userID:     "unknown",
			eventstore: expectEventstore(expectFilter()),
			assertErr:  denied,
		},
		{
			name:       "eventstore error is returned unchanged",
			userID:     "user2",
			eventstore: expectEventstore(expectFilterError(filterErr)),
			assertErr: func(t *testing.T, err error) {
				assert.ErrorIs(t, err, filterErr)
			},
		},
		{
			name:       "internal error of the permission check is returned unchanged",
			userID:     "user2",
			eventstore: expectEventstore(expectFilter(userEvent("user2", "org2"))),
			permissionCheck: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite, resourceOwner: "org2", resourceID: "user2",
				err: zerrors.ThrowInternal(nil, "TEST-1", "internal"),
			}),
			assertErr: func(t *testing.T, err error) {
				assert.True(t, zerrors.IsInternal(err))
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := &Commands{
				eventstore: expectEventstore()(t),
				checkPermission: func(_ context.Context, permission, orgID, resourceID string) error {
					assert.Failf(t, "unexpected permission check", "%s %s %s", permission, orgID, resourceID)
					return nil
				},
			}
			if tt.eventstore != nil {
				c.eventstore = tt.eventstore(t)
			}
			if tt.permissionCheck != nil {
				c.checkPermission = tt.permissionCheck(t)
			}
			err := c.CheckPermissionUserCredentials(ctx, tt.userID)
			if tt.assertErr == nil {
				assert.NoError(t, err)
				return
			}
			tt.assertErr(t, err)
		})
	}
}

func TestCommands_CheckPermissionUserCredentials_sameAnswer(t *testing.T) {
	ctx := authz.NewMockContext("instanceID", "org1", "user1")
	unknown := &Commands{eventstore: expectEventstore(expectFilter())(t)}
	existing := &Commands{
		eventstore: expectEventstore(expectFilter(&repository.Event{
			AggregateID:   "user2",
			AggregateType: "user",
			ResourceOwner: sql.NullString{String: "org2", Valid: true},
		}))(t),
		checkPermission: newMockPermissionCheckNotAllowed(),
	}
	errUnknown := unknown.CheckPermissionUserCredentials(ctx, "unknown")
	errExisting := existing.CheckPermissionUserCredentials(ctx, "user2")
	require.Error(t, errUnknown)
	assert.Equal(t, errUnknown.Error(), errExisting.Error())
	assert.Equal(t, errUnknown, errExisting)
}
