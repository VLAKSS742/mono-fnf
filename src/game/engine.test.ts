import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyJudgment,
  clampDt,
  computeAccuracy,
  computeNoteY,
  computeRank,
  createInitialStats,
  damp,
  getDemoSongs,
  judgeTiming,
  parseFnfChart,
} from './engine';

test('judgeTiming matches Psych Engine windows exactly', () => {
  assert.equal(judgeTiming(0), 'sick');
  assert.equal(judgeTiming(45), 'sick');
  assert.equal(judgeTiming(45.1), 'good');
  assert.equal(judgeTiming(90), 'good');
  assert.equal(judgeTiming(90.5), 'bad');
  assert.equal(judgeTiming(135), 'bad');
  assert.equal(judgeTiming(135.5), 'shit');
  assert.equal(judgeTiming(166), 'shit');
  assert.equal(judgeTiming(166.1), null);
});

test('damp produces identical results at 12 FPS vs 60 FPS vs 144 FPS', () => {
  let v12 = 0;
  let v60 = 0;
  let v144 = 0;
  const lambda = 12;
  const target = 100;

  for (let i = 0; i < 12; i++) v12 = damp(v12, target, lambda, 1 / 12);
  for (let i = 0; i < 60; i++) v60 = damp(v60, target, lambda, 1 / 60);
  for (let i = 0; i < 144; i++) v144 = damp(v144, target, lambda, 1 / 144);

  assert.ok(Math.abs(v12 - v60) < 0.001, `12fps=${v12} vs 60fps=${v60}`);
  assert.ok(Math.abs(v60 - v144) < 0.001, `60fps=${v60} vs 144fps=${v144}`);
});

test('clampDt guards against spikes and negatives', () => {
  assert.equal(clampDt(-0.2), 0);
  assert.equal(clampDt(NaN), 0);
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(0.5), 0.05);
});

test('computeNoteY is purely analytical and frame-rate independent', () => {
  const upscrollY = computeNoteY(2000, 1000, 150, 2.0, false);
  const downscrollY = computeNoteY(2000, 1000, 550, 2.0, true);
  assert.equal(upscrollY, 150 + 1000 * 0.45 * 2.0);
  assert.equal(downscrollY, 550 - 1000 * 0.45 * 2.0);
  assert.equal(computeNoteY(1000, 1000, 150, 3.0, false), 150);
});

test('parseFnfChart parses standard & Psych Engine JSON with mustHitSection mapping', () => {
  const sample = {
    song: {
      song: 'Test Track',
      bpm: 140,
      speed: 2.6,
      needsVoices: true,
      notes: [
        {
          mustHitSection: true,
          sectionNotes: [
            [1000, 0, 0], // player left
            [1250, 4, 200], // opponent left
            [1500, 3, 0, 'Hurt Note'], // skipped
          ],
        },
        {
          mustHitSection: false,
          sectionNotes: [
            [2000, 1, 0], // opponent down
            [2200, 6, 300], // player up
          ],
        },
      ],
    },
  };

  const chart = parseFnfChart(sample);
  assert.equal(chart.songName, 'Test Track');
  assert.equal(chart.bpm, 140);
  assert.equal(chart.speed, 2.6);
  assert.equal(chart.needsVoices, true);
  assert.equal(chart.notes.length, 4);

  const playerNotes = chart.notes.filter((n) => n.isPlayer);
  assert.equal(playerNotes.length, 2);
  assert.equal(playerNotes[0].lane, 0);
  assert.equal(playerNotes[0].strumTime, 1000);
  assert.equal(playerNotes[1].lane, 2);
  assert.equal(playerNotes[1].sustainLength, 300);
});

test('parseFnfChart rejects invalid JSON and empty charts with clear errors', () => {
  assert.throws(() => parseFnfChart(''), /пустой/);
  assert.throws(() => parseFnfChart('{bad json'), /синтаксис/);
  assert.throws(() => parseFnfChart(JSON.stringify({ song: { notes: [] } })), /секции/);
});

test('applyJudgment updates score, combo, health, accuracy, and rank correctly', () => {
  let stats = createInitialStats();
  stats = applyJudgment(stats, 'sick', 10);
  assert.equal(stats.score, 350);
  assert.equal(stats.combo, 1);
  assert.equal(stats.grade, 'S++');
  assert.equal(stats.clearFlag, 'MFC');

  stats = applyJudgment(stats, 'good', 70);
  assert.equal(stats.combo, 2);
  assert.equal(stats.clearFlag, 'GFC');
  assert.ok(stats.accuracy < 100 && stats.accuracy > 80);

  stats = applyJudgment(stats, 'miss', 0);
  assert.equal(stats.combo, 0);
  assert.equal(stats.maxCombo, 2);
  assert.equal(stats.counts.miss, 1);
  assert.equal(stats.clearFlag, 'SDCB');

  assert.equal(
    computeAccuracy({ sick: 10, good: 0, bad: 0, shit: 0, miss: 0 }),
    100,
  );
  assert.deepEqual(
    computeRank(100, { sick: 10, good: 0, bad: 0, shit: 0, miss: 0 }),
    { grade: 'S++', clearFlag: 'MFC' },
  );
});

test('demo songs contain sorted playable notes', () => {
  const demos = getDemoSongs();
  assert.ok(demos.length >= 2);
  for (const song of demos) {
    const playerNotes = song.chart.notes.filter((n) => n.isPlayer);
    assert.ok(playerNotes.length > 20);
    for (let i = 1; i < song.chart.notes.length; i++) {
      assert.ok(song.chart.notes[i].strumTime >= song.chart.notes[i - 1].strumTime);
    }
  }
});
