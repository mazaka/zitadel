package command

import (
	"context"

	"github.com/zitadel/zitadel/internal/zerrors"
)

func errUserCredentialPermission() error {
	// No parent error: the response must not depend on the target user.
	return zerrors.ThrowPermissionDenied(nil, "COMMAND-cRd7q", "Errors.PermissionDenied")
}

// CheckPermissionUserCredentials allows the call if the caller is the user itself
// or has user.write in the resource owner of the target user.
// The resource owner is read from the eventstore, never taken from the request.
// Callers without permission always get the same error, whether the user exists or not.
// An empty userID is left to the command, which returns its own error for it.
func (c *Commands) CheckPermissionUserCredentials(ctx context.Context, userID string) error {
	if userID == "" {
		return nil
	}
	err := c.checkPermissionUpdateUser(ctx, "", userID, true)
	if err == nil {
		return nil
	}
	// Infrastructure errors do not depend on the target user and stay visible for operations.
	if !zerrors.IsZitadelError(err) || zerrors.IsInternal(err) {
		return err
	}
	return errUserCredentialPermission()
}
