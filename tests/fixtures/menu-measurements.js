'use strict';

// #11080. A page has one thread for layout. Keep the three independent
// browsers and four frames per browser, but collect each group's answer
// before asking for more. The screen comparisons need the original order.
module.exports = async function measure(views, prepare, evaluateGroups) {
  const rows = new Array(views.length);
  await Promise.all([0, 1, 2].map(async function (n) {
    const share = views.filter((_, i) => i % 3 === n);
    const groups = [];
    for (let i = 0; i < share.length; i += 4) {
      groups.push((i ? '' : prepare) + 'window.measureMenus(' + JSON.stringify(share.slice(i, i + 4)) + ')');
    }
    const answers = await evaluateGroups(groups);
    if (answers.length !== groups.length) throw new Error('Missing or extra menu layout group in share ' + (n + 1));
    for (let g = 0; g < answers.length; g++) {
      const batch = answers[g];
      if (!Array.isArray(batch) || batch.length !== Math.min(4, share.length - 4 * g)) {
        throw new Error('Incomplete menu layout group ' + (g + 1) + ' in share ' + (n + 1));
      }
      for (let j = 0; j < batch.length; j++) {
        const index = n + (4 * g + j) * 3;
        if (JSON.stringify(batch[j]?.at) !== JSON.stringify(views[index])) {
          throw new Error('Unexpected menu layout at view ' + (index + 1));
        }
        rows[index] = batch[j];
      }
    }
  }));
  return rows;
};
