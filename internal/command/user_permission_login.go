package command

import (
	"context"

	"github.com/zitadel/zitadel/internal/api/authz"
	"github.com/zitadel/zitadel/internal/zerrors"
)

// checkPermissionChangeLogin guards creating a user and changing its email address, username or metadata.
// It requires user.write in the resource owner of the target user, also for the own account.
func (c *Commands) checkPermissionChangeLogin(ctx context.Context, resourceOwner, userID string) error {
	err := c.checkPermissionUpdateUser(ctx, resourceOwner, userID, false)
	// Callers without any membership get a not found error, which would be misleading for the own account.
	if zerrors.IsNotFound(err) && userID != "" && userID == authz.GetCtxData(ctx).UserID {
		return zerrors.ThrowPermissionDenied(nil, "COMMAND-lG8wn", "Errors.PermissionDenied")
	}
	return err
}

// NewPermissionCheckCreateUser requires user.write in the organization the user is created in,
// also if the given user ID is the caller's own.
func (c *Commands) NewPermissionCheckCreateUser(ctx context.Context) PermissionCheck {
	return func(resourceOwner, userID string) error {
		return c.checkPermissionChangeLogin(ctx, resourceOwner, userID)
	}
}

// CheckPermissionChangeMyLogin is checkPermissionChangeLogin for the authenticated user.
// The resource owner is read from the eventstore, never taken from the request.
func (c *Commands) CheckPermissionChangeMyLogin(ctx context.Context) error {
	return c.checkPermissionChangeLogin(ctx, "", authz.GetCtxData(ctx).UserID)
}
