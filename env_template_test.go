package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Every environment variable the code or Compose reads must have an entry in
// .env.example, so the template stays the complete list of settings.
func TestEnvTemplateListsEverySetting(t *testing.T) {
	template, err := os.ReadFile(".env.example")
	if err != nil {
		t.Fatal(err)
	}
	listed := map[string]bool{}
	for _, line := range strings.Split(string(template), "\n") {
		if name, _, ok := strings.Cut(strings.TrimSpace(line), "="); ok && !strings.HasPrefix(line, "#") {
			listed[name] = true
		}
	}

	read := map[string]bool{}
	goRead := regexp.MustCompile(`(?:getEnv\w*|env|os\.Getenv)\("([A-Z][A-Z0-9_]+)"`)
	sources, _ := filepath.Glob("*.go")
	for _, source := range sources {
		if strings.HasSuffix(source, "_test.go") {
			continue
		}
		body, err := os.ReadFile(source)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range goRead.FindAllStringSubmatch(string(body), -1) {
			read[match[1]] = true
		}
	}
	composeRead := regexp.MustCompile(`\$\{([A-Z][A-Z0-9_]+)`)
	composeFiles, _ := filepath.Glob("docker-compose*.yml")
	deployFiles, _ := filepath.Glob("deploy/*/compose*.yml")
	composeFiles = append(composeFiles, deployFiles...)
	for _, source := range composeFiles {
		body, err := os.ReadFile(source)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range composeRead.FindAllStringSubmatch(string(body), -1) {
			read[match[1]] = true
		}
	}
	if len(read) < 20 {
		t.Fatalf("found only %d settings; the scan is broken", len(read))
	}
	for name := range read {
		if !listed[name] {
			t.Errorf(".env.example has no entry for %s", name)
		}
	}
}
