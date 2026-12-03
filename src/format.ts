export const num = (v: number, d = 1) => {
  const s = v.toFixed(d);
  return Number(s) === 0 ? (0).toFixed(d) : s.replace('-', '−');
};
export const signed = (v: number, d = 1) => (Number(v.toFixed(d)) > 0 ? '+' : '') + num(v, d);
export const pct = (v: number, d = 1) => `${num(v, d)}%`;

export const ASSETS = {
  csv: 'assets/NFHS5_Source_Extract.csv',
  xlsx: 'assets/Schooling_and_Early_Marriage_NFHS5.xlsx',
  pdf: 'assets/NFHS5_Illustrated_Report.pdf',
};

export const X_LABEL = 'Women aged 15–49 with 10+ years of schooling (%)';
export const Y_LABEL = 'Women aged 20–24 married before 18 (%)';
export const X_LABEL_W = 'Schooling minus state mean (pp)';
export const Y_LABEL_W = 'Marriage before 18 minus state mean (pp)';
