import { describe, expect, it } from 'vitest';
import { buildFeedbackCsv } from './feedback.js';

describe('domain/feedback', () => {
  it('mengekspor CSV dengan header dan urutan kolom yang sama dengan aplikasi', () => {
    const csv = buildFeedbackCsv([
      {
        id: 'fb-1',
        rating: 5,
        label: 'positif',
        score: 0.8,
        text: 'Mantap, aplikasinya membantu sekali!',
      },
      {
        id: 'fb-2',
        rating: 2,
        label: 'negatif',
        score: 0.7,
        text: 'Sering error dan membingungkan, kurang suka.',
      },
    ]);
    expect(csv.split('\n')).toEqual([
      'id,rating,label,score,teks',
      'fb-1,5,Positif,0.80,"Mantap, aplikasinya membantu sekali!"',
      'fb-2,2,Negatif,0.70,"Sering error dan membingungkan, kurang suka."',
    ]);
  });

  it('mengosongkan kolom rating/label/score bila tidak ada dan meng-escape kutip + baris baru', () => {
    const csv = buildFeedbackCsv([
      {
        id: 'fb-3',
        rating: null,
        label: null,
        score: null,
        text: 'Dia bilang "keren"\nsekali',
      },
    ]);
    expect(csv.split('\n')).toEqual([
      'id,rating,label,score,teks',
      'fb-3,,,,"Dia bilang ""keren"" sekali"',
    ]);
  });

  it('hanya berisi header bila daftar kosong', () => {
    expect(buildFeedbackCsv([])).toBe('id,rating,label,score,teks');
  });
});
