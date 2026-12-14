export async function reportStep(label, run) {
  const start = performance.now();
  const seconds = () => ((performance.now() - start) / 1000).toFixed(1) + 's';
  console.log(label);
  const timer = setInterval(
    () => console.log(label + ' (still waiting, ' + seconds() + ')'),
    15000,
  );
  try {
    const result = await run();
    console.log('  Done (' + seconds() + ') ' + label);
    return result;
  } catch (error) {
    console.error('  Failed (' + seconds() + ') ' + label);
    throw error;
  } finally {
    clearInterval(timer);
  }
}
