#!/usr/bin/env bash
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAR="${TLA_JAR:-$HERE/tools/tla2tools.jar}"
WORKERS="${TLC_WORKERS:-auto}"
STATES="$HERE/states"
LINE_FILTER="${2:-}"

PAGE_CONFIGS=(DvPFlow.cfg DvPFlowReais.cfg DvPFlowLive.cfg DvPFlowFair.cfg)
PROTOCOL_CONFIGS=(MCHappy.cfg MCHappyFwd.cfg MCFourRuns.cfg MCPage.cfg MCAdversary.cfg MCLoanAbovePrice.cfg MCTwoLoans.cfg
  MCAdversaryFwd.cfg MCMistakesDebtor.cfg MCMistakesFidc.cfg MCLending.cfg MCLendingRegulator.cfg MCRegulator.cfg
  MCRegulatorDeposit.cfg)
WITNESS_FIELDS=5
MUTANT_FIELDS=7

usage() {
  cat <<'TEXT'
Runs TLC on the DvP models. README.md explains each model and each rule.

  ./check.sh page        The page model (DvPFlow.tla): rules, liveness, and the Python mirror.
  ./check.sh protocol    The protocol model (DvPProtocol.tla): each scenario of MCProtocol.tla.
  ./check.sh witnesses   Each line of witnesses.txt. TLC must reach the state (the rule must fail).
  ./check.sh mutants     Each line of mutants.txt, which puts one error into a model. TLC must find the
                         error with the rule that the line names, or must find none for SURVIVES.
  ./check.sh all         All the parts. The exit code is 0 only if each part passes.

  ./check.sh witnesses <regex>   Only the lines of witnesses.txt that match the regular expression.
  ./check.sh mutants <regex>     The same for mutants.txt, for example: ./check.sh mutants '^p-'

Environment:
  TLA_JAR      path of tla2tools.jar (default: tools/tla2tools.jar, which git ignores)
  TLC_WORKERS  number of TLC workers (default: auto)
TEXT
}

require_jar() {
  if [[ ! -f "$JAR" ]]; then
    echo "tla2tools.jar not found at $JAR" >&2
    echo "Download it from https://github.com/tlaplus/tlaplus/releases and put it there, or set TLA_JAR." >&2
    exit 2
  fi
  mkdir -p "$STATES"
}

run_tlc() {
  local dir="$1" module="$2" config="$3" meta exit_code
  meta="$(mktemp -d "$STATES/meta-XXXXXX")"
  (cd "$dir" && java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers "$WORKERS" -deadlock \
      -noGenerateSpecTE -metadir "$meta" -config "$config" "$module" 2>&1)
  exit_code=$?
  rm -rf -- "${meta:?}"
  return $exit_code
}

tlc_found_no_error() {
  local tlc_output="$1"
  grep -q "No error has been found" <<<"$tlc_output"
}

# TLC names a part of a rule, not the rule, when the rule is a refinement such as PageRefinement.
tlc_reported_a_violation() {
  local tlc_output="$1"
  grep -qE "^Error: .*(is violated|was violated|were violated|is equal to FALSE)" <<<"$tlc_output"
}

rule_is_temporal() {
  local rule="$1"
  [[ "$rule" == "PageRefinement" ]] && return 0
  awk -v r="$rule" '$1 == r && $2 == "==" { f = 1 } f { print; n++ } n >= 2 { exit }' "$HERE"/*.tla \
    | grep -qE '\[\]\[|<>|\[\]\('
}

distinct_states_line() {
  local tlc_output="$1"
  grep -oE "[0-9]+ distinct states found" <<<"$tlc_output" | tail -1
}

copy_models_to_new_dir() {
  local dir
  dir="$(mktemp -d "$STATES/run-XXXXXX")"
  cp "$HERE"/*.tla "$HERE"/*.cfg "$dir"/
  echo "$dir"
}

replace_constants() {
  local config="$1" overrides="$2" item name
  [[ -z "$overrides" ]] && return 0
  local IFS=';'
  for item in $overrides; do
    item="${item#"${item%%[![:space:]]*}"}"
    name="${item%% *}"
    if [[ "$name" == "SPECIFICATION" ]]; then sed -i -e "s|^SPECIFICATION .*|$item|" "$config"; continue; fi
    if ! grep -qE "^  $name " "$config"; then echo "FAIL: no constant $name in $config" >&2; return 1; fi
    sed -i -e "s|^  $name .*|  $item|" "$config"
  done
}

keep_only_rule() {
  local config="$1" rule="$2"
  sed -i -E '/^(INVARIANT|INVARIANTS|PROPERTY|PROPERTIES)\b/d' "$config"
  if rule_is_temporal "$rule"; then echo "PROPERTY $rule" >> "$config"; else echo "INVARIANT $rule" >> "$config"; fi
}

line_is_skipped() {
  local line="$1"
  [[ -z "${line//[[:space:]]/}" ]] && return 0
  [[ -n "$LINE_FILTER" && ! "$line" =~ $LINE_FILTER ]] && return 0
  return 1
}

has_field_count() {
  local line="$1" expected="$2" separators="${1//[^|]/}"
  [[ $(( ${#separators} + 1 )) -eq $expected ]]
}

check_configs() {
  local module="$1" config tlc_output failed=0; shift
  for config in "$@"; do
    tlc_output="$(run_tlc "$HERE" "$module" "$config")"
    if tlc_found_no_error "$tlc_output"; then
      printf 'ok   %-20s %s\n' "$config" "$(distinct_states_line "$tlc_output")"
    else printf 'FAIL %-20s\n' "$config"; echo "$tlc_output" | tail -40; failed=1; fi
  done
  return $failed
}

check_page() {
  local failed=0 mirror_output
  check_configs DvPFlow.tla "${PAGE_CONFIGS[@]}" || failed=1
  if mirror_output="$(python3 -I "$HERE/check_model.py" 2>&1)"; then
    printf 'ok   %-20s %s\n' "check_model.py" "$mirror_output"
  else printf 'FAIL %-20s\n' "check_model.py"; echo "$mirror_output"; failed=1; fi
  return $failed
}

check_protocol() {
  check_configs MCProtocol.tla "${PROTOCOL_CONFIGS[@]}"
}

check_witnesses() {
  local failed=0 line rule module config overrides what_the_trace_shows dir tlc_output
  while IFS= read -r line || [[ -n "$line" ]]; do
    line_is_skipped "$line" && continue
    if ! has_field_count "$line" "$WITNESS_FIELDS"; then
      printf 'FAIL a witness needs %s fields: %s\n' "$WITNESS_FIELDS" "$line"; failed=1; continue
    fi
    IFS='|' read -r rule module config overrides what_the_trace_shows <<<"$line"
    dir="$(copy_models_to_new_dir)"
    if replace_constants "$dir/$config" "$overrides" && keep_only_rule "$dir/$config" "$rule"; then
      tlc_output="$(run_tlc "$dir" "$module" "$config")"
      if tlc_reported_a_violation "$tlc_output"; then
        printf 'ok   reached  %-32s %-18s %s\n' "$rule" "$config" "$overrides"
      else
        printf 'FAIL not reached %-28s %s %s\n' "$rule" "$config" "$overrides"
        echo "$tlc_output" | tail -15; failed=1
      fi
    else failed=1; fi
    rm -rf -- "${dir:?}"
  done < "$HERE/witnesses.txt"
  return $failed
}

check_mutants() {
  local failed=0 line name source sed_expression module config rule overrides dir tlc_output original
  while IFS= read -r line || [[ -n "$line" ]]; do
    line_is_skipped "$line" && continue
    if ! has_field_count "$line" "$MUTANT_FIELDS"; then
      printf 'FAIL a mutant needs %s fields, and its sed expression can have no "|": %s\n' \
        "$MUTANT_FIELDS" "$line"; failed=1; continue
    fi
    IFS='|' read -r name source sed_expression module config rule overrides <<<"$line"
    dir="$(copy_models_to_new_dir)"
    original="$(cat "$dir/$source")"
    sed -i -E -e "$sed_expression" "$dir/$source"
    if [[ "$(cat "$dir/$source")" == "$original" ]]; then
      printf 'FAIL %-28s the sed expression did not change %s\n' "$name" "$source"; failed=1
    elif ! replace_constants "$dir/$config" "$overrides"; then failed=1
    elif [[ "$rule" == "SURVIVES" ]]; then
      tlc_output="$(run_tlc "$dir" "$module" "$config")"
      if tlc_found_no_error "$tlc_output"; then printf 'ok   survives %-28s %s\n' "$name" "$config"
      else
        printf 'FAIL %-28s expected no error in %s\n' "$name" "$config"
        echo "$tlc_output" | tail -15; failed=1
      fi
    else
      keep_only_rule "$dir/$config" "$rule"
      tlc_output="$(run_tlc "$dir" "$module" "$config")"
      if tlc_reported_a_violation "$tlc_output"; then
        printf 'ok   killed   %-28s %-26s %s\n' "$name" "$rule" "$config"
      else
        printf 'FAIL %-28s %s did not fail in %s\n' "$name" "$rule" "$config"
        echo "$tlc_output" | tail -15; failed=1
      fi
    fi
    rm -rf -- "${dir:?}"
  done < "$HERE/mutants.txt"
  return $failed
}

check_all() {
  local failed=0
  echo "== page model";     check_page      || failed=1
  echo "== protocol model"; check_protocol  || failed=1
  echo "== witnesses";      check_witnesses || failed=1
  echo "== mutants";        check_mutants   || failed=1
  if [[ $failed -eq 0 ]]; then echo "ALL PASS"; else echo "SOME CHECKS FAILED"; fi
  return $failed
}

case "${1:-all}" in
  page)      require_jar; check_page ;;
  protocol)  require_jar; check_protocol ;;
  witnesses) require_jar; check_witnesses ;;
  mutants)   require_jar; check_mutants ;;
  all)       require_jar; check_all ;;
  help|-h|--help) usage ;;
  *) usage >&2; exit 2 ;;
esac
