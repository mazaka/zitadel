package types

import (
	"github.com/zitadel/zitadel/internal/domain"
	"github.com/zitadel/zitadel/internal/zerrors"
)

// codeArgs are the arguments holding the code of the emails that state a code instead of a link.
var codeArgs = map[string]string{
	domain.VerifyEmailMessageType:    "Code",
	domain.PasswordResetMessageType:  "Code",
	domain.VerifyEmailOTPMessageType: "OTP",
}

// codeOfEmail returns the code and true if the email of the type states a code instead of a link.
// An email without its code would be useless, so a missing one is an error.
func codeOfEmail(messageType string, args map[string]any) (string, bool, error) {
	arg, ok := codeArgs[messageType]
	if !ok {
		return "", false, nil
	}
	code, _ := args[arg].(string)
	if code == "" {
		return "", true, zerrors.ThrowInternal(nil, "MAIL-c0dE1", "Errors.Internal")
	}
	return code, true, nil
}
