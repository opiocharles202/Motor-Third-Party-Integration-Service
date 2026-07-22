import { renderEmailLayout } from './email-layout';

describe('renderEmailLayout', () => {
  it('includes the title, status label, and every row label/value', () => {
    const html = renderEmailLayout({
      statusLabel: 'Success',
      accentColor: '#1a7f37',
      title: 'Nightly payments sync completed successfully',
      rows: [{ label: 'Records fetched', value: '62' }],
    });

    expect(html).toContain('Nightly payments sync completed successfully');
    expect(html).toContain('Success');
    expect(html).toContain('Records fetched');
    expect(html).toContain('62');
  });

  it('escapes HTML in row values so an untrusted error message cannot inject markup', () => {
    const html = renderEmailLayout({
      statusLabel: 'Failed',
      accentColor: '#c62828',
      title: 'Nightly payments sync failed',
      rows: [{ label: 'Error', value: '<script>alert(1)</script> & "quoted"' }],
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&amp;');
    expect(html).toContain('&quot;quoted&quot;');
  });

  it('includes the footer note only when provided', () => {
    const withNote = renderEmailLayout({
      statusLabel: 'Failed',
      accentColor: '#c62828',
      title: 'x',
      rows: [],
      footerNote: 'Check the logs.',
    });
    const withoutNote = renderEmailLayout({
      statusLabel: 'Success',
      accentColor: '#1a7f37',
      title: 'x',
      rows: [],
    });

    expect(withNote).toContain('Check the logs.');
    expect(withoutNote).not.toContain('Check the logs.');
  });
});
