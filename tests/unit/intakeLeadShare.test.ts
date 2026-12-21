import { describe, it, expect } from 'vitest';
import { buildIntakeLeadShareText, whatsAppShareUrl } from '@/app/lib/intakeLeadShare';

describe('buildIntakeLeadShareText', () => {
  it('includes contact details, answers, notes and doctor review', () => {
    const text = buildIntakeLeadShareText(
      { name: 'Sandhiya', phone: '918072948072', city: 'chennai', source: 'plan-my-journey', clinicLocation: 'chennai', primaryConcern: 'Female', createdAt: '2026-12-17T06:00:00Z', doctorNotes: 'Review in clinic' },
      [
        { question: 'Your age group', answer: '18–25' },
        { question: 'Any specific issue standing out right now?', answer: 'Pigmentation' },
      ],
      ['Dark spots on cheeks'],
    );
    expect(text).toContain('*Name:* Sandhiya');
    expect(text).toContain('*Phone:* 918072948072');
    expect(text).toContain('*City:* chennai');
    expect(text).toContain('*Source:* plan-my-journey');
    expect(text).toContain('*Date:* 17 Dec 2026');
    expect(text).toContain('• Your age group: 18–25');
    expect(text).toContain('• Any specific issue standing out right now?: Pigmentation');
    expect(text).toContain('*Patient note*\nDark spots on cheeks');
    expect(text).toContain('*Doctor review*\n*Doctor notes:* Review in clinic');
  });

  it('leaves out empty fields and unanswered questions', () => {
    const text = buildIntakeLeadShareText({ name: '', email: '', phone: '9000000000' }, [{ question: 'Skin type', answer: '—' }]);
    expect(text).toContain('*Name:* Anonymous');
    expect(text).not.toContain('Email');
    expect(text).not.toContain('Intake answers');
    expect(text).not.toContain('Doctor review');
  });

  it('marks QR leads in the source', () => {
    expect(buildIntakeLeadShareText({ source: 'quiz', qrSource: true }, [])).toContain('*Source:* quiz (QR)');
  });
});

describe('whatsAppShareUrl', () => {
  it('encodes the text for wa.me', () => {
    expect(whatsAppShareUrl('*Hi* & bye\nnext')).toBe('https://wa.me/?text=*Hi*%20%26%20bye%0Anext');
  });
});
