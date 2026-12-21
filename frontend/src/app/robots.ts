import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/sample-report', '/privacy', '/terms', '/login'],
        disallow: ['/dashboard', '/upload', '/documents', '/compare', '/settings', '/history'],
      },
    ],
  };
}
