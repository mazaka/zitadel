package command

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/zitadel/zitadel/internal/api/authz"
	"github.com/zitadel/zitadel/internal/domain"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/eventstore/repository"
	"github.com/zitadel/zitadel/internal/zerrors"
)

func TestCommands_checkPermissionChangeLogin(t *testing.T) {
	ctx := authz.NewMockContext("instanceID", "org1", "user1")
	permissionDenied := zerrors.ThrowPermissionDenied(nil, "AUTH-AWfge", "No matching permissions found")
	noMembership := zerrors.ThrowNotFound(nil, "AUTHZ-cdgFk", "membership not found")
	internal := zerrors.ThrowInternal(nil, "TEST-1", "internal")

	tests := []struct {
		name          string
		resourceOwner string
		userID        string
		checkErr      error
		wantErr       error
	}{
		{name: "own user with user.write, allowed", resourceOwner: "org1", userID: "user1"},
		{name: "other user with user.write, allowed", resourceOwner: "org2", userID: "user2"},
		{
			name: "own user without user.write, denied", resourceOwner: "org1", userID: "user1",
			checkErr: permissionDenied, wantErr: permissionDenied,
		},
		{
			name: "own user without membership, denied", resourceOwner: "org1", userID: "user1",
			checkErr: noMembership,
			wantErr:  zerrors.ThrowPermissionDenied(nil, "COMMAND-lG8wn", "Errors.PermissionDenied"),
		},
		{
			name: "other user without membership, error unchanged", resourceOwner: "org2", userID: "user2",
			checkErr: noMembership, wantErr: noMembership,
		},
		{
			name: "own user, internal error unchanged", resourceOwner: "org1", userID: "user1",
			checkErr: internal, wantErr: internal,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := &Commands{checkPermission: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite,
				resourceOwner: tt.resourceOwner, resourceID: tt.userID, err: tt.checkErr,
			})(t)}
			assert.ErrorIs(t, c.checkPermissionChangeLogin(ctx, tt.resourceOwner, tt.userID), tt.wantErr)
		})
		t.Run("create user: "+tt.name, func(t *testing.T) {
			c := &Commands{checkPermission: mockDomainPermissionChecks(expectedCheck{
				ctx: ctx, permission: domain.PermissionUserWrite,
				resourceOwner: tt.resourceOwner, resourceID: tt.userID, err: tt.checkErr,
			})(t)}
			assert.ErrorIs(t, c.NewPermissionCheckCreateUser(ctx)(tt.resourceOwner, tt.userID), tt.wantErr)
		})
	}
}

func TestCommands_CheckPermissionChangeMyLogin(t *testing.T) {
	// The request org (org1) differs from the resource owner of the user (org2).
	ctx := authz.NewMockContext("instanceID", "org1", "user1")
	filterErr := errors.New("filter error")
	userEvent := &repository.Event{
		AggregateID:   "user1",
		AggregateType: "user",
		ResourceOwner: sql.NullString{String: "org2", Valid: true},
	}
	check := func(err error) func(*testing.T) domain.PermissionCheck {
		return mockDomainPermissionChecks(expectedCheck{
			ctx: ctx, permission: domain.PermissionUserWrite, resourceOwner: "org2", resourceID: "user1", err: err,
		})
	}

	tests := []struct {
		name            string
		eventstore      func(*testing.T) *eventstore.Eventstore
		permissionCheck func(*testing.T) domain.PermissionCheck
		wantErr         error
	}{
		{
			name:            "user.write in the resource owner, allowed",
			eventstore:      expectEventstore(expectFilter(userEvent)),
			permissionCheck: check(nil),
		},
		{
			name:            "without membership, denied",
			eventstore:      expectEventstore(expectFilter(userEvent)),
			permissionCheck: check(zerrors.ThrowNotFound(nil, "AUTHZ-cdgFk", "membership not found")),
			wantErr:         zerrors.ThrowPermissionDenied(nil, "COMMAND-lG8wn", "Errors.PermissionDenied"),
		},
		{
			name:       "eventstore error unchanged",
			eventstore: expectEventstore(expectFilterError(filterErr)),
			permissionCheck: func(t *testing.T) domain.PermissionCheck {
				return func(context.Context, string, string, string) error {
					assert.Fail(t, "unexpected permission check")
					return nil
				}
			},
			wantErr: filterErr,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := &Commands{eventstore: tt.eventstore(t), checkPermission: tt.permissionCheck(t)}
			assert.ErrorIs(t, c.CheckPermissionChangeMyLogin(ctx), tt.wantErr)
		})
	}
}
