import assert from 'node:assert/strict';
import test from 'node:test';
import { parseResumeText } from '../scripts/parse-resume.mjs';
import { classifyWork } from '../lib/assess.mjs';

const SAMPLE = `工作经历
深圳正浩创新科技有限公司
2026.01-至今
海外营销|欧美及拉美市场
负责墨西哥和巴西三个官方账号的日常用户运营。
深圳速图摄影器材有限公司
2024.08-2026.01
海外社媒运营|美国、尼日利亚市场
负责Instagram账号运营,月均更新20+条内容。
教育经历
华北理工大学
2016.09-2020.06
全日制本科
无机非金属材料科学与工程`;

test('parser keeps company before date and position|region after date', () => {
  const parsed = parseResumeText(SAMPLE, 'sample.txt');
  assert.equal(parsed.work.length, 2);
  assert.deepEqual(parsed.work.map((w) => w.company), [
    '深圳正浩创新科技有限公司',
    '深圳速图摄影器材有限公司',
  ]);
  assert.match(parsed.work[0].position, /海外营销/);
  assert.match(parsed.work[1].position, /海外社媒运营/);
});

test('parser maps school + degree + major for docx-like education', () => {
  const parsed = parseResumeText(SAMPLE, 'sample.txt');
  assert.equal(parsed.education.length, 1);
  assert.equal(parsed.education[0].school, '华北理工大学');
  assert.equal(parsed.education[0].degreeName, '本科');
  assert.match(parsed.education[0].major, /无机非金属材料/);
});

test('classifier treats Facebook group operation as direct community', () => {
  const result = classifyWork({
    company: '广州菲鹿儿商贸有限公司',
    position: '私域运营|东南亚市场',
    startYearMonStr: '2023.06',
    endYearMonStr: '2023.08',
    description: '负责Facebook群组内容策划、产品推广及KOC拓展维护,累计拉新5000+。',
  });
  assert.equal(result.category, 'community');
  assert.equal(result.overseas, true);
});

test('classifier treats direct official account operation as social', () => {
  const result = classifyWork({
    company: '深圳正浩创新科技有限公司',
    position: '海外营销|欧美及拉美市场',
    startYearMonStr: '2026.01',
    endYearMonStr: '至今',
    description: '负责三个官方账号的日常用户运营,处理私信和评论,支持引流转化。',
  });
  assert.equal(result.category, 'social');
  assert.equal(result.overseas, true);
});

test('parser recovers a dated role placed after 自我评价/基本信息', () => {
  const late = `黄欣然
工作经历
深圳市恺臻科技有限公司
用户研究员2025.01-2026.04
主导北美女性消费人群画像。
基本信息
电话：15977748505
自我评价
擅长海外用户洞察与社群运营。
动思创新(深圳)科技发展有限公司
用户运营专员2026.05-2026.09
1.社媒与社群运营
负责 Facebook 群组、Instagram 及 YouTube 日常运营。
职业技能
英语流利`;
  const parsed = parseResumeText(late, 'late.txt');
  assert.equal(parsed.work.length, 2);
  assert.equal(parsed.work[1].company, '动思创新(深圳)科技发展有限公司');
  assert.equal(parsed.work[1].position, '用户运营专员');
  assert.match(parsed.work[1].description, /Facebook 群组/);
});
