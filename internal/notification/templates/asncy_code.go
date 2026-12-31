package templates

import _ "embed"

// CodeTemplate is the template of emails that only state a code.
// It is part of the binary, so it applies to existing instances without changing their stored template.
//
//go:embed asncy_code.html
var CodeTemplate string
