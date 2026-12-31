package templates

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The template is a copy, so changes of the default template have to be applied to it as well.
func TestCodeTemplate_matchesDefaultTemplate(t *testing.T) {
	const (
		meta        = `  <meta name="format-detection" content="telephone=no">` + "\n"
		blockEnd    = `{{if .IncludeFooter}}`
		codeStart   = `align="center" style="font-size:0px;padding:20px 25px;"`
		buttonStart = `align="center" vertical-align="middle" class="shadow"`
	)
	content, err := os.ReadFile("../static/templates/template.html")
	require.NoError(t, err)

	without := func(template, start string) string {
		before, rest, found := strings.Cut(template, start)
		require.True(t, found, start)
		_, after, found := strings.Cut(rest, blockEnd)
		require.True(t, found, blockEnd)
		return before + after
	}
	require.Contains(t, CodeTemplate, meta)
	assert.Equal(t,
		without(string(content), buttonStart),
		without(strings.Replace(CodeTemplate, meta, "", 1), codeStart),
	)
}
