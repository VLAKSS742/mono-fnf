import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRelPath, scanModFiles, type VirtualModFile } from './modScanner';

function mockFile(path: string, content: string): VirtualModFile {
  const name = path.split('/').pop() ?? path;
  return {
    path,
    name,
    readText: async () => content,
    getBlob: () => new Blob([content]),
  };
}

const CHART_JSON = JSON.stringify({
  song: {
    song: 'Test Bop',
    bpm: 130,
    speed: 2.5,
    needsVoices: true,
    stage: 'alley',
    notes: [
      {
        mustHitSection: true,
        sectionNotes: [
          [1000, 0, 0],
          [1500, 1, 200],
        ],
      },
    ],
  },
});

const ENEMY_CHAR_JSON = JSON.stringify({
  image: 'characters/dad',
  scale: 1,
  flip_x: false,
  sing_duration: 6,
  animations: [
    { anim: 'idle', name: 'Dad idle dance', fps: 24, loop: false, offsets: [0, 0] },
    { anim: 'singLEFT', name: 'Dad Sing Note LEFT', fps: 24, loop: false, offsets: [-10, 10] },
  ],
});

const ENEMY_XML = `<TextureAtlas imagePath="dad.png">
  <SubTexture name="Dad idle dance0000" x="0" y="0" width="120" height="240"/>
  <SubTexture name="Dad Sing Note LEFT0000" x="120" y="0" width="130" height="240"/>
</TextureAtlas>`;

test('normalizeRelPath normalizes slashes and leading dots', () => {
  assert.equal(normalizeRelPath('.\\myMod\\data//song\\chart.json'), 'myMod/data/song/chart.json');
});

test('scanModFiles extracts songs, enemy characters, stage backgrounds, and detects desktop shaders', async () => {
  const files: VirtualModFile[] = [
    mockFile('CoolMod/data/test-bop/test-bop-hard.json', CHART_JSON),
    mockFile('CoolMod/songs/test-bop/Inst.ogg', 'inst-data'),
    mockFile('CoolMod/songs/test-bop/Voices.ogg', 'voices-data'),
    mockFile('CoolMod/characters/dad.json', ENEMY_CHAR_JSON),
    mockFile('CoolMod/images/characters/dad.xml', ENEMY_XML),
    mockFile('CoolMod/images/characters/dad.png', 'png-data'),
    mockFile('CoolMod/images/alley_bg.png', 'bg-data'),
    mockFile('CoolMod/images/icons/icon-dad.png', 'icon-data'),
    mockFile('CoolMod/shaders/bloom.frag', 'void main() {}'),
    mockFile('CoolMod/scripts/fx.lua', 'initLuaShader("vcr")'),
  ];

  const result = await scanModFiles(files);
  assert.equal(result.mod.name, 'CoolMod');
  assert.equal(result.songs.length, 1);
  assert.equal(result.songs[0].title, 'Test Bop (HARD)');
  assert.equal(result.songs[0].needsVoices, true);
  assert.equal(result.songs[0].stageName, 'alley');

  assert.equal(result.characters.length, 1);
  assert.equal(result.characters[0].name, 'dad');
  assert.equal(result.characters[0].isEnemy, true);

  assert.equal(result.stages.length, 1);
  assert.equal(result.stages[0].name, 'alley_bg');

  assert.equal(result.mod.optimizedShadersCount, 2);
  assert.ok(result.mod.shaderNames.includes('bloom'));
  assert.ok(result.mod.shaderNames.includes('fx.lua'));
});

test('scanModFiles rejects folder with no recognizable FNF assets', async () => {
  await assert.rejects(() => scanModFiles([mockFile('Random/readme.txt', 'hello')]));
});
