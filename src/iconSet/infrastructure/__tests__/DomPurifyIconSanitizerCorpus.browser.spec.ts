// Browser tier: hosts run the sanitizer in Chromium, whose XML and HTML
// parsers are the ones an attacker faces. jsdom runs the same corpus in the
// unit tier, so a parser difference shows up as a failure in one tier only.
import { describeSanitizerBypassCorpus } from "./sanitizerBypassCorpusSuite";

describeSanitizerBypassCorpus();
