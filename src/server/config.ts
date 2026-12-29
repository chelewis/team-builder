const number = (name: string, fallback: number) => {
  const raw = process.env[name];
  const value = raw ? Number(raw) : fallback;
  // A mistyped limit must not turn into "no limit".
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

export const aiConfig = () => ({
  guestPerDay: number('LIMIT_GUEST_PER_DAY', 5),
  userPerDay: number('LIMIT_USER_PER_DAY', 20),
  ipPerDay: number('LIMIT_IP_PER_DAY', 20),
  guestResumesPerDay: number('LIMIT_GUEST_RESUMES_PER_DAY', 5),
  userResumesPerDay: number('LIMIT_USER_RESUMES_PER_DAY', 20),
  ipResumesPerDay: number('LIMIT_IP_RESUMES_PER_DAY', 20),
  dailyCapUsd: number('DAILY_SPEND_CAP_USD', 5),
  // US dollars per million tokens. Set these to match the model's current price.
  inputPrice: number('PRICE_INPUT_PER_MTOK', 2),
  outputPrice: number('PRICE_OUTPUT_PER_MTOK', 10),
});
