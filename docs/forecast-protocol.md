# Forecast test plan

Written 2026-12-19, before any forecast error was computed. Any later change is listed under "Changes" at the bottom.

**Question.** Does the ECCI-EC, as it could have been computed at the time, help predict unemployment among Americans aged 20–24?

**Timing.** For index month t, a forecaster stands on the 20th of month t+1 and sees only data published by then (ALFRED vintages). Origins run from 2016-01 to the latest month. A month whose youth unemployment rate was not yet published on that day is skipped.

**Primary target.** Unemployment rate, ages 20–24 (LNS14000036), at t+1 and t+3, scored against the first published value.

**Secondary target.** The ECCI-EC itself at t+1 and t+3, scored against the value computed from the data available on the 20th of the month after the target month, using the scaling known at the origin.

**Index in real time.** Same formulas as methodology.html. Scaling window: the 60 months to the origin until 2019-12, then 2015–2019.

**Models.** Each predicts the change from month t, by least squares on all earlier data in that same vintage.
1. `none`: no change. The baseline.
2. `ar`: last month's change and the change over three months.
3. `ar+us`: `ar` plus the gap between youth and overall unemployment, and the three-month change in overall unemployment.
4. `ar+ecci`: `ar` plus the ECCI-EC level and its three-month change. **The primary model.**
5. `ar+dims`: `ar` plus the five dimension scores, with ridge shrinkage (penalty 10 on standardised predictors, fixed in advance).

Training pairs whose origin or target falls in 2020-03 to 2020-12 are left out of training from then on.

**Scores.** Root mean squared error relative to `none` and to `ar`. Reported three ways: all origins; leaving out origins or targets in 2020-03 to 2020-12 (the headline comparison); and from 2022 on.

**Tests.** Diebold–Mariano with the Harvey small-sample correction, and Clark–West for nested models. The index "helps" only if `ar+ecci` has lower error than both `none` and `ar` on the headline comparison with one-sided p < 0.05. Every model is reported whatever the result.

## Reading the first test (added 2026-12-22, after its results were seen)

The plan above named two tests but not which one decides. `ar+ecci` contains `ar`, and `ar` contains `none`, so every comparison is between nested models. For nested models the Diebold–Mariano test with standard critical values is known to be undersized and to lack power (Clark and McCracken 2001); the Clark–West test is the standard one (Clark and West 2007). Both are reported. Under Clark–West the first test's bar is met at both horizons; under Diebold–Mariano it is not. This reading was chosen after the results were seen, which is why the second test below was written down before it was run.

## Second test (written 2026-12-22, before it was run)

**Why.** A single month's unemployment rate for ages 20–24 carries roughly half a point of sampling noise, which no model can forecast. The second test aims at the part that can be forecast.

**Target.** The three-month average of the unemployment rate for ages 20–24, 6 and 12 months ahead. The forecaster at origin t sees the average of months t−2 to t as published on the origin day. The actual value is the average of the first published values for months T−2 to T, where T = t + 6 or t + 12. Same origins, same timing and the same treatment of 2020 as the first test.

**Models.** Each predicts the change in the three-month average, by least squares on all earlier data in that vintage.
1. `none`: no change.
2. `ar`: the average's change over the last 3 months and over the last 6 months.
3. `ar+ecci`: `ar` plus the ECCI-EC three-month average and the ECCI-EC change over the last 6 months. **The primary model.**

No other model, target, horizon or sample is tried.

**Decision.** Leaving out 2020 (origins or targets in 2020-03 to 2020-12). Four one-sided Clark–West tests: `ar+ecci` against `none` and against `ar`, at 6 and at 12 months. The index "helps" if, after a Holm correction across these four at 5%, it beats `ar` at one horizon or more and its error is lower than both `none` and `ar` at that horizon. Diebold–Mariano is reported beside every test. All numbers are published whatever the outcome.

## Changes
- 2026-12-19, before any forecast error was computed: ALFRED returned no copies of three retail series for the earliest dates (MRTSSM451USS and MRTSSM454USN seen before 2018-02, MRTSSM7225USN seen before 2019-02). In those months the spending score (SMI) averages the retail inputs that were available; nothing is filled in from later data.
