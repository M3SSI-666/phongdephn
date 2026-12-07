import test from 'node:test';
import assert from 'node:assert/strict';
import { khoaThietKe, khopThietKe } from '../src/utils/quyCanShared.js';

test('1PN, 1N và cách viết khác đều là một', () => {
  for (const x of ['1PN', '1N', '1n', '1pn', '1 PN', '1 ngủ', '1 Phòng ngủ', '1 phong ngu', ' 1N '])
    assert.equal(khoaThietKe(x), '1PN', x);
  assert.equal(khoaThietKe('3N'), '3PN');
});

test('lọc "1PN" ra cả căn ghi 1N, không lẫn sang 2N hay 10PN', () => {
  assert.equal(khopThietKe('1N', '1PN'), true);
  assert.equal(khopThietKe('1PN', '1N'), true);
  assert.equal(khopThietKe('2N', '1PN'), false);
  assert.equal(khopThietKe('10PN', '1PN'), false);
});

test('thiết kế không có số phòng ngủ vẫn so được', () => {
  assert.equal(khopThietKe('Duplex', 'duplex'), true);
  assert.equal(khopThietKe('Studio', '1PN'), false);
  assert.equal(khopThietKe('', '1PN'), false);
});
