import { useRef, useState } from 'react';
import type { District } from '../analysis/parse';
import {
  attributes, clusterInterval, coordinates, describe, fitModel, leaveOneStateOut, median, quantile,
} from '../analysis/stats';
import Cards from '../components/Cards';
import { Disclosure, DistrictSearch, DistrictTable, Downloads } from '../components/common';
import IntervalPlot from '../components/IntervalPlot';
import { Figure, OmissionPlot, PairBars, RangePlot, ResidualHistogram } from '../components/ReportFigures';
import Scatter, { Key } from '../components/Scatter';
import { num, pct } from '../format';

const REFS: [string, string?][] = [
  ['UNICEF (2023). Ending Child Marriage: A Profile of Progress in India.', 'https://data.unicef.org/resources/ending-child-marriage-a-profile-of-progress-in-india-2023/'],
  ['International Institute for Population Sciences and ICF (2021). National Family Health Survey (NFHS-5), 2019–21: India, Volume I.', 'https://dhsprogram.com/publications/publication-fr375-dhs-final-reports.cfm'],
  ['Pratap Vardhan and Bhanu K (2020). Dataset for NFHS-5 (2019–20). Phase I district CSV transcription, CC BY 4.0. Source of the analytical observations.', 'https://doi.org/10.7910/DVN/42WNZF'],
  ['Ministry of Health and Family Welfare and IIPS. NFHS-5 India Districts Factsheet Data (Provisional). Official survey catalogue.', 'https://data.gov.in/catalog/national-family-health-survey-5-nfhs-5-india-districts-factsheet-data-provisional'],
  ['UNICEF India. Ending Child Marriage compendium. Andhra Pradesh district heat map.', 'https://www.unicef.org/india/media/13441/file/Ending%20Child%20Marriage%20Compendium%20of%20HIS%20%281%29.pdf.pdf'],
  ['Advanced Statistics, IPM 2025–30. OLS IPM2025-30.pdf. Course material.'],
  ['Advanced Statistics, IPM 2025–30. Attributes PART 1 IPM2025-30.pdf and Attributes Full.pdf. Course material.'],
  ['A. Colin Cameron and Douglas L. Miller (2015). A Practitioner’s Guide to Cluster-Robust Inference. Journal of Human Resources, 50(2), 317–372.', 'https://doi.org/10.3368/jhr.50.2.317'],
];

const MEMBERS = [
  ['Jandhyala Sai Srikiran', '17A'], ['Tanmay Khare', '38A'], ['Karunya Uppala', '39A'],
  ['Priyanshu Prasad', '40A'], ['Anadi Vijay Pathak', '04A'],
];

export default function Study({ rows, pair, selectedKey, onSelect, goChallenge }: {
  rows: District[]; pair: District[]; selectedKey: string | null; onSelect: (k: string | null) => void; goChallenge: () => void;
}) {
  const evidence = useRef<HTMLHeadingElement>(null);
  const [withinSelected, setWithinSelected] = useState<string | null>(null);
  const p = fitModel(rows, 'pooled');
  const w = fitModel(rows, 'within');
  if (!p.ok || !w.ok) return <p role="alert">The study estimates cannot be computed from this file.</p>;
  const fit = p.fit;
  const intervals = [
    { name: 'Pooled districts', f: fit },
    { name: 'Within state / UT', f: w.fit },
  ].flatMap(({ name, f }) => {
    const ci = clusterInterval(f);
    return ci.ok ? [{ name, value: 10 * f.slope, low: 10 * ci.low, high: 10 * ci.high }] : [];
  });
  const ten = 10 * fit.slope;
  const states = new Set(rows.map((r) => r.state)).size;
  const selected = rows.find((r) => r.key === selectedKey) ?? null;
  const negativeFits = fit.points.filter((pt) => pt.fitted < 0).length;

  const dx = describe(rows.map((r) => r.x))!;
  const dy = describe(rows.map((r) => r.y))!;
  const quart = (v: number[]) => [quantile(v, 0.25), quantile(v, 0.75)];
  const qx = quart(rows.map((r) => r.x));
  const qy = quart(rows.map((r) => r.y));
  const omitted = leaveOneStateOut(rows);
  const t = attributes(rows, median(rows.map((r) => r.x)), median(rows.map((r) => r.y)));
  const within = w.fit;
  const [first, second] = pair;
  const gapX = first.x - second.x;
  const gapY = first.y - second.y;
  const fitAt = (v: number) => fit.intercept + fit.slope * v;

  const explore = () => {
    evidence.current?.scrollIntoView({ block: 'start' });
    evidence.current?.focus({ preventScroll: true });
  };

  return (
    <div className="study">
      <section className="hero">
        <div>
          <p className="eyebrow">Advanced Statistics · District study</p>
          <h1 tabIndex={-1}>Schooling and Marriage <em>Before 18</em></h1>
          <p className="question">Across these districts, how does marriage before 18 vary with women’s schooling?</p>
          <p className="scope">{rows.length} districts · {states} states and union territories · NFHS-5 Phase I, 2019–20</p>
          <div className="actions">
            <button className="primary" onClick={explore}>Explore the district data</button>
            <button onClick={goChallenge}>Start the challenge</button>
          </div>
          <dl className="hero-stats">
            <div><dt>pp per 10 points of schooling</dt><dd className="rust">{num(ten, 2)}</dd></div>
            <div><dt>Pearson correlation</dt><dd>{num(fit.r!, 2)}</dd></div>
            <div><dt>pp within the same state</dt><dd className="rust">{num(10 * w.fit.slope, 2)}</dd></div>
          </dl>
        </div>
        <Cards pair={pair} folio />
      </section>

      <nav className="toc" aria-label="On this page">
        {([['evidence-h', 'The pattern'], ['resid-h', 'Residuals'], ['two-h', 'Stability'], ['attr-h', 'Attributes'], ['design-h', 'Design'], ['limits-h', 'Conclusion']] as const).map(
          ([id, name]) => (
            <button key={id} onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })}>{name}</button>
          ),
        )}
      </nav>

      <section aria-labelledby="evidence-h">
        <h2 id="evidence-h" ref={evidence} tabIndex={-1}>Districts with more schooling tend to report less early marriage</h2>
        <div className="toolbar">
          <DistrictSearch id="study-search" rows={rows} selected={selected} onSelect={onSelect} />
          <Key />
        </div>
        <Scatter points={coordinates(rows, 'pooled')} fit={fit} mode="pooled" selectedKey={selectedKey} onSelect={onSelect} />
        <p className="finding">
          A 10-percentage-point (pp) higher district schooling rate goes with a rate of marriage before 18 that is, on the
          fitted line, <strong>{num(Math.abs(ten), 2)} pp {ten < 0 ? 'lower' : 'higher'}</strong>.
        </p>
        <Disclosure summary="About the two measures and the line">
          {() => (
            <>
              <p className="note">
          Two different populations: schooling is measured among <strong>women aged 15–49</strong>; marriage before 18 among{' '}
          <strong>women aged 20–24</strong>. The line is drawn over the whole observed schooling range, and {negativeFits}{' '}
          districts receive a fitted rate below 0%. No real rate can be negative, so the line is a poor guide there.
        </p>
        <p>
          The fitted pooled line is Y = {num(fit.intercept, 2)} − {num(Math.abs(fit.slope), 3)}X. Zero falls outside the 95%
          interval, so we reject the null hypothesis of no slope at the five per cent level under the stated model
          assumptions. The lowest observed schooling rate was {pct(dx.min)}, so the intercept should not be read as a real
          zero-schooling district. The Pearson correlation is {num(fit.r!, 3)} and the line accounts for{' '}
          {pct(100 * fit.r2!)} of the variation. At schooling levels of 30% and 40% the fitted rates are about{' '}
          {pct(fitAt(30))} and {pct(fitAt(40))}, but districts around both levels are widely scattered.
        </p>
            </>
          )}
        </Disclosure>
        <Disclosure summary="Show calculation">
          {() => (
            <div className="calc">
              <p>n = {fit.n}; mean schooling x̄ = {num(fit.meanX, 4)}; mean marriage ȳ = {num(fit.meanY, 4)}</p>
              <p>Sxx = Σ(x − x̄)² = {num(fit.sxx, 2)}; Sxy = Σ(x − x̄)(y − ȳ) = {num(fit.sxy, 2)}</p>
              <p>b = Sxy / Sxx = {num(fit.slope, 6)}; a = ȳ − b·x̄ = {num(fit.intercept, 5)}</p>
              <p>Fitted: y = {num(fit.intercept, 3)} + ({num(fit.slope, 4)})·x; r = {num(fit.r!, 4)}; R² = {num(fit.r2!, 4)}; RMSE = {num(fit.rmse, 2)} pp</p>
            </div>
          )}
        </Disclosure>
        <Disclosure summary="View the districts as a table">{() => <DistrictTable rows={rows} />}</Disclosure>
      </section>

      <section aria-labelledby="resid-h">
        <h2 id="resid-h">How far districts fall from the line</h2>
        <p className="lead">Many districts sit far from the line: schooling alone is an imprecise guide to any one district.</p>
        <Figure
          title="Residuals from the pooled line"
          note="Each district supplies one residual. Bars count districts in five-point intervals; zero marks exact agreement. A positive residual means the observed rate exceeds the fitted rate."
        >
          <ResidualHistogram residuals={fit.points.map((pt) => pt.residual)} />
        </Figure>
        <Disclosure summary="Read about the spread">
          {() => (
            <>
              <p>
          The root mean squared residual is {num(fit.rmse, 2)} pp. The spread of actual district rates around the line is
          large relative to the difference associated with ten more points of schooling, so a fitted percentage is an
          imprecise guide to any one district.
        </p>
            </>
          )}
        </Disclosure>
        <Figure
          title="Schooling and early marriage relative to each district’s state mean"
          note="Each point is a district after subtracting its state/UT mean on each axis. The line through zero is the common within-state fit."
        >
          <Scatter points={within.points} fit={within} mode="within" selectedKey={withinSelected} onSelect={setWithinSelected} />
        </Figure>
        <Disclosure summary="Read about the within-state comparison">
          {() => (
            <>
              <p>
          Confining comparisons to districts within the same state gives a difference of{' '}
          {num(Math.abs(10 * within.slope), 2)} points lower per ten schooling points. Changing the comparison changes the
          fitted slope. The gap between the two estimates is descriptive; a causal decomposition or a test of their
          difference would need further analysis.
        </p>
            </>
          )}
        </Disclosure>
      </section>

      <section aria-labelledby="two-h">
        <h2 id="two-h">How stable is the schooling gradient?</h2>
        <p className="lead">The negative slope remains within states and after leaving out any one state or union territory.</p>
        <Figure
          title="Pooled and within-state estimates"
          note={<>Bars are approximate 95% model-based intervals, clustered by state/UT ({states} clusters); the dashed line marks zero. Neither interval tests the difference between the two estimates.</>}
        >
          <IntervalPlot rows={intervals} />
        </Figure>
        <div className="table-scroll">
          <table>
            <caption>Difference in early marriage per 10 points of schooling</caption>
            <thead><tr><th>Model</th><th className="n">Difference (pp)</th><th className="n">95% interval (pp)</th></tr></thead>
            <tbody>
              {intervals.map((r) => (
                <tr key={r.name}><th scope="row">{r.name}</th><td className="n">{num(r.value, 2)}</td><td className="n">{num(r.low, 2)} to {num(r.high, 2)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <Disclosure summary="What can we conclude?">
          {() => (
            <ul>
              <li>Among these {rows.length} districts, higher schooling goes with lower early-marriage prevalence, both overall and within states.</li>
              <li>Every district has equal weight. District averages here are not national prevalence figures.</li>
              <li>Coverage is Phase I only (2019–20): {states} states and union territories, with survey-era district names.</li>
              <li>The data cannot show whether an individual woman’s schooling changed when she married, and do not establish cause.</li>
              <li>The intervals do not carry household-level survey uncertainty in the published percentages.</li>
            </ul>
          )}
        </Disclosure>
        <Figure
          title="The estimate after each state or union territory is omitted"
          note="Each dot is one refit. Vertical stacking separates nearby estimates and carries no statistical meaning. The dashed line marks the original estimate."
        >
          <OmissionPlot values={omitted} full={ten} />
        </Figure>
        <Disclosure summary="Read about the omission check">
          {() => (
            <>
              <p>
          The {omitted.length} refits range from {num(omitted[0].value, 2)} (without {omitted[0].state}) to{' '}
          {num(omitted[omitted.length - 1].value, 2)} (without {omitted[omitted.length - 1].state}). The negative sign
          survives every omission. This checks sensitivity to any one jurisdiction; it does not remove shared sources of
          bias, such as household circumstances or the different ages covered by the two indicators.
        </p>
            </>
          )}
        </Disclosure>
      </section>

      <section aria-labelledby="attr-h">
        <h2 id="attr-h">Association of attributes</h2>
        <p className="lead">Higher early marriage is far more common among districts with lower schooling.</p>
        <p>
          Each district is classed as higher schooling at or above the median of {pct(dx.median)}, and higher early
          marriage at or above {pct(dy.median)}. These thresholds describe the observed distribution; they are not policy
          targets.
        </p>
        <div className="table-scroll">
          <table>
            <caption>District counts by schooling and early-marriage category</caption>
            <thead><tr><th>Schooling category</th><th className="n">Higher marriage</th><th className="n">Lower marriage</th><th className="n">Total</th></tr></thead>
            <tbody>
              <tr><th scope="row">Higher schooling</th><td className="n">{t.a}</td><td className="n">{t.b}</td><td className="n">{t.a + t.b}</td></tr>
              <tr><th scope="row">Lower schooling</th><td className="n">{t.c}</td><td className="n">{t.d}</td><td className="n">{t.c + t.d}</td></tr>
              <tr><th scope="row">Total</th><td className="n">{t.a + t.c}</td><td className="n">{t.b + t.d}</td><td className="n">{rows.length}</td></tr>
            </tbody>
          </table>
        </div>
        <Figure title="Share of districts in the higher early-marriage category" note="The denominators are counts of districts, not of girls or women.">
          <div className="bars">
            {([['Higher schooling', t.shareHighRow!, t.a, t.a + t.b, 'bar'], ['Lower schooling', t.shareLowRow!, t.c, t.c + t.d, 'bar rust']] as const).map(
              ([name, share, k, n, cls]) => (
                <div className="bar-row" key={name}>
                  <span>{name}</span>
                  <span className="bar-track"><span className={cls} style={{ width: `${share}%` }} /></span>
                  <span className="mono">{pct(share)} ({k} of {n})</span>
                </div>
              ),
            )}
          </div>
        </Figure>
        <Disclosure summary="Read what the table shows, with Yule’s Q">
          {() => (
            <>
              <p>
          The two shares differ by {num(t.shareLowRow! - t.shareHighRow!)} percentage points. Yule’s Q = (ad − bc)/(ad + bc)
          = <strong>{num(t.q!, 3)}</strong>. It uses the same observations as the regression, so the agreement is another
          description of the data, not independent confirmation.
        </p>
        <p>
          The {t.a} districts with both higher schooling and higher marriage matter in practice: a programme that looked
          only below the schooling median would miss {t.a} of the {t.a + t.c} districts at or above the marriage median.
          Equally, {t.d} districts below the schooling median also fall below the marriage median.
        </p>
            </>
          )}
        </Disclosure>
      </section>

      <section aria-labelledby="design-h">
        <h2 id="design-h">Research question, design and measures</h2>
        <div className="split">
          <h3>Question and hypothesis</h3>
          <div>
                  <p>
          How much does the percentage of women aged 20–24 married before 18 differ for each ten-point increase in the share
          of women with ten or more years of schooling? And how much uncertainty remains when schooling rates are similar?
          About one in four young women in India had married or entered a union before 18, with differences by education,
          household wealth and rural residence.
        </p>
        <p>
          The primary null hypothesis is that the pooled slope equals zero; we expected a negative slope. A secondary
          comparison asks whether the association persists among districts in the same state or union territory.
        </p>
          </div>
        </div>
        <div className="split">
          <h3>Design and respondents</h3>
          <div>
                  <p>
            A cross-sectional reading of published survey estimates. Each district counts once. We fit a
            straight line across districts, then repeat the comparison inside each state.
          </p>
        <p>
          We used published district estimates as secondary data. NFHS-5 used a stratified household survey: villages in
          rural areas and census enumeration blocks in urban areas, then households within them. Our group recruited no
          respondents. All {rows.length} Phase I districts with both measures are included, each counted once irrespective
          of population, so these averages are not national estimates.
        </p>
          </div>
        </div>
        <div className="split">
          <h3>Measures</h3>
          <div>
                  <p>
          X is the percentage of women aged 15–49 with ten or more years of schooling; it measures a district’s educational
          environment. Y is the percentage of women aged 20–24 married before 18, among all women of that age. A low X cannot
          show that the women counted in Y left school before they married.
        </p>
          </div>
        </div>
        <div className="split">
          <h3>Data preparation</h3>
          <div>
          <p>One row per district, range-checked, with nothing imputed.</p>
          <Disclosure summary="Read how the data were checked">
            {() => (
              <>
          <p>
          Two indicators were selected by their wording and reshaped into one row per state and district:{' '}
          {rows.length * 2} values for {rows.length} districts. Each percentage was checked to lie between 0 and 100,
          reported zeros were kept and nothing was imputed. All thirteen Andhra Pradesh early-marriage values matched a
          second publication of the same survey.
        </p>
              </>
            )}
          </Disclosure>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <caption>Distribution of district estimates (sample standard deviation)</caption>
            <thead><tr><th>Indicator (%)</th><th className="n">Mean</th><th className="n">SD</th><th className="n">Median</th><th className="n">Min</th><th className="n">Max</th></tr></thead>
            <tbody>
              {([['Schooling', dx], ['Early marriage', dy]] as const).map(([name, d]) => (
                <tr key={name}>
                  <th scope="row">{name}</th><td className="n">{num(d.mean, 2)}</td><td className="n">{num(d.sd!, 2)}</td>
                  <td className="n">{num(d.median)}</td><td className="n">{num(d.min)}</td><td className="n">{num(d.max)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Figure title="The middle half and full range of district estimates" note="Thick segments span the 25th to 75th percentiles, circles mark medians and thin segments reach the minimum and maximum.">
          <RangePlot rows={rows} />
        </Figure>
        <p>
          The central half of districts runs from {pct(qx[0])} to {pct(qx[1])} for schooling and from {pct(qy[0])} to{' '}
          {pct(qy[1])} for early marriage.
        </p>
        <div className="split">
          <h3>Estimation</h3>
          <div>
          <p>Ordinary least squares, with standard errors clustered by state.</p>
          <Disclosure summary="Read how the line and intervals were estimated">
            {() => (
              <>
          <p>
          We fitted Y = a + bX by ordinary least squares and read 10b as the contrast of interest. For the within-state
          comparison we subtracted each state’s mean from both variables and regressed through the origin, which gives each
          state its own intercept and a common slope. Standard errors are clustered by state/UT with a finite-sample
          correction and a t value with {states - 1} degrees of freedom. We also refitted the pooled line {states} times,
          omitting one jurisdiction each time.
        </p>
              </>
            )}
          </Disclosure>
          </div>
        </div>
        </section>

      <section aria-labelledby="limits-h">
        <h2 id="limits-h">District comparison, limitations and conclusion</h2>
        <Disclosure summary="Show the Andhra Pradesh comparison (reveals the challenge answer)">
          {() => (
            <>
              <Figure
                title="Similar schooling rates in two Andhra Pradesh districts"
                note="Selected for the largest early-marriage gap among Andhra Pradesh pairs within two schooling points. It illustrates an extreme case."
              >
                <PairBars pair={pair} />
              </Figure>
              <p>
                Schooling differs by {num(Math.abs(gapX))} points while early marriage differs by {num(Math.abs(gapY))}.
                The pooled slope would imply a gap of about {num(Math.abs(fit.slope * gapX))} points. This unusually large
                gap is not typical of districts with similar schooling.
              </p>
              <p>
                Do girls in the two districts meet different obstacles to continuing secondary school, or do marriage
                decisions differ among households with similar opportunities? Answering would need records or interviews
                linking schooling histories, household circumstances and marriage timing, which this study does not have.
              </p>
            </>
          )}
        </Disclosure>
        <h3>Limitations</h3>
        <ul className="tiles">
          <li>The data describe districts. They cannot show what happened to any individual woman and do not establish cause.</li>
          <li>Districts with identical rates can differ in their mix of rural and urban communities, income groups and generations.</li>
          <li>One survey phase: “higher” compares places, not change over time. Other areas of India are absent.</li>
          <li>Published percentages carry sampling and reporting error, and precision differs between districts even though each has equal weight.</li>
          <li>Later conditions and boundary changes limit current operational targeting.</li>
        </ul>
        <div className="split">
          <h3>Using the findings</h3>
          <div>
                  <p>
          Compare a district’s observed early-marriage rate with the value its schooling rate suggests, then ask local
          organisations what the difference might reflect. Consider too how many girls each district represents.
        </p>
          </div>
        </div>
        <div className="split">
          <h3>Conclusion</h3>
          <div>
                  <p>
          Across {rows.length} districts, ten more points of schooling went with {num(Math.abs(ten), 2)} points less early
          marriage; within states the figure was {num(Math.abs(10 * within.slope), 2)}, and the attributes analysis pointed
          the same way. The strongest finding is that this consistent relationship coexists with substantial variation among
          districts at similar schooling levels. Education and early-marriage figures are best read together, with attention
          to where their patterns diverge.
        </p>
          </div>
        </div>
        <Disclosure summary="Course concepts and calculations">
          {() => (
            <div className="calc">
              <p>Mean = ΣZ/n; sample SD s = √[Σ(Z − Z̄)²/(n − 1)].</p>
              <p>b = Sxy/Sxx; a = Ȳ − bX̄; here a = {num(fit.intercept, 4)}, b = {num(fit.slope, 5)}.</p>
              <p>r = Sxy/√(Sxx·Syy) = {num(fit.r!, 3)}; R² = 1 − Σe²/Syy = {num(fit.r2!, 4)}; RMSE = √(Σe²/n) = {num(fit.rmse, 2)}.</p>
              <p>Within state: centre X and Y on state means; slope = Σxy/Σx² = {num(within.slope, 5)}.</p>
              <p>Clustered SE(b) = √[C·Σu²]/Σz², u = Σze within each state, C = [G/(G − 1)]·[(n − 1)/(n − K)], K = 2 pooled or G + 1 within.</p>
              <p>Interval per 10 points = 10·[b ± t·SE(b)], with G − 1 degrees of freedom.</p>
              <p>Yule’s Q = ({t.a}×{t.d} − {t.b}×{t.c})/({t.a}×{t.d} + {t.b}×{t.c}) = {num(t.q!, 3)}.</p>
            </div>
          )}
        </Disclosure>
      </section>

      <section className="closing" aria-labelledby="src-h">
        <h2 id="src-h">Files, references and group</h2>
        <h3>Downloads</h3>
        <Downloads />
        <h3>References</h3>
        <ol className="refs">
          {REFS.map(([t, u]) => <li key={t}>{t}{u && <> <a href={u} target="_blank" rel="noreferrer">Open source</a></>}</li>)}
        </ol>
        <h3>Group</h3>
        <ul className="roster">
          {MEMBERS.map(([n, r]) => <li key={r}>{n} <span className="mono">({r})</span></li>)}
        </ul>
        <p className="note">Advanced Statistics, IPM 2025–30.</p>
      </section>
    </div>
  );
}
