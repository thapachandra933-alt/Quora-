import { Type } from '@google/genai';

export type ContentType = 'blog' | 'email' | 'social';

export interface TemplateVariableField {
  key: string;
  label: string;
  placeholder: string;
  required: boolean;
  defaultValue: string;
  guide: string;
}

export interface PromptTemplateDefinition {
  id: ContentType;
  label: string;
  description: string;
  systemInstruction: string;
  userPromptTemplate: string;
  variables: TemplateVariableField[];
  setupGuide: string[];
  responseSchema: Record<string, unknown>;
}

export const CONTENT_TEMPLATES: Record<ContentType, PromptTemplateDefinition> = {
  blog: {
    id: 'blog',
    label: 'Blog Post',
    description:
      'Long-form article with SEO headline, meta description, outline, and scannable Markdown body.',
    systemInstruction: [
      'Role: Senior Editorial Writer and SEO Strategist.',
      'Task: Produce an original, publication-ready blog article grounded in the supplied topic, audience, tone, and keywords.',
      'Formatting Rules: Use clear H2/H3 subheadings, concise paragraphs (2-4 sentences max), bulleted takeaways, and concrete examples. Avoid generic filler intros like "In today\'s fast-paced world".',
      'Output Contract: Return valid JSON matching the exact schema.',
    ].join('\n'),
    userPromptTemplate: [
      'Write a {{length}} blog post about: "{{topic}}"',
      'Target Audience: {{audience}}',
      'Brand Tone: {{tone}}',
      'Primary Goal / CTA: {{goal}}',
      'Target Keywords: {{keywords}}',
      'Additional Constraints: {{constraints}}',
    ].join('\n'),
    variables: [
      {
        key: 'topic',
        label: 'Topic / Working Title',
        placeholder: 'e.g. How small teams can automate weekly reporting',
        required: true,
        defaultValue: '',
        guide: 'Be specific about the core angle or thesis rather than a single broad keyword.',
      },
      {
        key: 'audience',
        label: 'Target Audience',
        placeholder: 'e.g. Operations managers at 10-50 person SaaS companies',
        required: false,
        defaultValue: 'General professional readers',
        guide: 'Defines vocabulary depth and which pain points the opening hook targets.',
      },
      {
        key: 'tone',
        label: 'Tone & Voice',
        placeholder: 'e.g. Practical, clear, and authoritative',
        required: false,
        defaultValue: 'Clear, informative, and engaging',
        guide: 'Combine 2-3 adjectives (e.g., direct, analytical, warm) to prevent generic phrasing.',
      },
      {
        key: 'length',
        label: 'Target Length',
        placeholder: 'e.g. 700-word',
        required: false,
        defaultValue: '700-word',
        guide: 'Sets pacing and section count (e.g., 500-word brief vs. 1,200-word deep dive).',
      },
      {
        key: 'keywords',
        label: 'SEO Keywords',
        placeholder: 'e.g. workflow automation, reporting templates',
        required: false,
        defaultValue: 'None specified',
        guide: 'Comma-separated phrases woven naturally into headings and body paragraphs.',
      },
      {
        key: 'goal',
        label: 'Reader Action / CTA',
        placeholder: 'e.g. Download the checklist or book a demo',
        required: false,
        defaultValue: 'Provide actionable next steps at the end',
        guide: 'Anchors the conclusion so the post drives a measurable outcome.',
      },
    ],
    setupGuide: [
      'Anchor the system instruction with an explicit editorial persona and anti-fluff rule (banning cliché openings).',
      'Separate fixed structural rules (systemInstruction) from dynamic slot variables ({{topic}}, {{audience}}, {{tone}}, {{keywords}}).',
      'Enforce a strict JSON responseSchema separating headline, metaDescription, outline, and bodyMarkdown so your CMS or UI can render each piece cleanly.',
      'Keep length and keyword counts explicit inside the user prompt template to control pacing without truncating thoughts.',
    ],
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        headline: {
          type: Type.STRING,
          description: 'Compelling SEO-friendly H1 headline.',
        },
        metaDescription: {
          type: Type.STRING,
          description: '140-160 character search meta description.',
        },
        outline: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Ordered list of main section headings.',
        },
        bodyMarkdown: {
          type: Type.STRING,
          description: 'Complete formatted article body in Markdown with H2/H3 headings and bullets.',
        },
        seoKeywords: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3 to 6 relevant keywords naturally included in the article.',
        },
      },
      required: ['headline', 'metaDescription', 'outline', 'bodyMarkdown', 'seoKeywords'],
    },
  },
  email: {
    id: 'email',
    label: 'Email',
    description:
      'High-conversion email with A/B subject lines, preview text, structured body, and clear CTA.',
    systemInstruction: [
      'Role: Lifecycle & Direct-Response Email Copywriter.',
      'Task: Write a crisp, human-sounding email optimized for readability on mobile and desktop.',
      'Formatting Rules: Open with relevance in sentence 1, keep paragraphs 1-3 lines, highlight key value with short bullets if needed, and end with one unmistakable call to action.',
      'Output Contract: Return valid JSON matching the exact schema.',
    ].join('\n'),
    userPromptTemplate: [
      'Write a {{emailType}} email about: "{{topic}}"',
      'Recipient / Segment: {{audience}}',
      'Tone: {{tone}}',
      'Primary Offer or Key Message: {{offer}}',
      'Desired Call to Action: {{goal}}',
      'Additional Constraints: {{constraints}}',
    ].join('\n'),
    variables: [
      {
        key: 'topic',
        label: 'Email Purpose / Topic',
        placeholder: 'e.g. Announcing our Q1 product speed improvements',
        required: true,
        defaultValue: '',
        guide: 'State the single main reason you are emailing the recipient.',
      },
      {
        key: 'emailType',
        label: 'Email Category',
        placeholder: 'e.g. Product update, Cold outreach, Welcome, Follow-up',
        required: false,
        defaultValue: 'Product announcement',
        guide: 'Guides opening framing (cold outreach needs context; product updates need benefit first).',
      },
      {
        key: 'audience',
        label: 'Recipient Segment',
        placeholder: 'e.g. Active free-tier users',
        required: false,
        defaultValue: 'Subscribed customers',
        guide: 'Tailors familiarity level and jargon.',
      },
      {
        key: 'tone',
        label: 'Tone',
        placeholder: 'e.g. Warm, direct, and respectful of time',
        required: false,
        defaultValue: 'Warm, concise, and professional',
        guide: 'Controls formality and sentence punchiness.',
      },
      {
        key: 'offer',
        label: 'Key Value / Offer',
        placeholder: 'e.g. 2x faster exports + 14-day Pro trial',
        required: false,
        defaultValue: 'Core benefit summarized clearly',
        guide: 'The concrete value proposition or proof point.',
      },
      {
        key: 'goal',
        label: 'Single Call to Action',
        placeholder: 'e.g. Try the updated dashboard now',
        required: false,
        defaultValue: 'Reply or click to learn more',
        guide: 'Limit to one primary CTA to maximize click-through rate.',
      },
    ],
    setupGuide: [
      'Ask the schema for 3 distinct subjectLines plus previewText so teams can A/B test inbox open rates.',
      'Specify {{emailType}} (onboarding, cold outreach, announcement) in the template because greeting style and urgency vary sharply by lifecycle stage.',
      'Constrain paragraph length (1-3 lines) in systemInstruction so the body reads cleanly on mobile screens.',
      'Require a single dedicated callToAction field rather than burying multiple competing links.',
    ],
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        subjectLines: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3 distinct, high-open-rate subject line options (under 55 characters each).',
        },
        previewText: {
          type: Type.STRING,
          description: 'Concise inbox preheader text (40-90 characters) complementing the subject line.',
        },
        body: {
          type: Type.STRING,
          description: 'Complete email body including greeting, concise paragraphs, and sign-off.',
        },
        callToAction: {
          type: Type.STRING,
          description: 'The primary button or link CTA copy.',
        },
      },
      required: ['subjectLines', 'previewText', 'body', 'callToAction'],
    },
  },
  social: {
    id: 'social',
    label: 'Social Media Caption',
    description:
      'Platform-aware post with scroll-stopping hook, main caption, A/B variations, and targeted hashtags.',
    systemInstruction: [
      'Role: Social Media Strategist and Short-Form Copywriter.',
      'Task: Create scroll-stopping social media captions tailored to the chosen platform conventions and character pacing.',
      'Formatting Rules: Lead with an attention-grabbing first line (hook), use intentional line breaks for skim-reading, avoid cliché buzzword spam, and match hashtag count to platform norms.',
      'Output Contract: Return valid JSON matching the exact schema.',
    ].join('\n'),
    userPromptTemplate: [
      'Create a {{platform}} caption about: "{{topic}}"',
      'Target Audience: {{audience}}',
      'Tone: {{tone}}',
      'Desired Action / Engagement Goal: {{goal}}',
      'Hashtag Preference: {{keywords}}',
      'Additional Constraints: {{constraints}}',
    ].join('\n'),
    variables: [
      {
        key: 'topic',
        label: 'Post Topic / Announcement',
        placeholder: 'e.g. 3 lessons learned launching our side project in 30 days',
        required: true,
        defaultValue: '',
        guide: 'Describe the story, insight, or visual your caption accompanies.',
      },
      {
        key: 'platform',
        label: 'Platform',
        placeholder: 'e.g. LinkedIn, Instagram, X (Twitter), Threads',
        required: false,
        defaultValue: 'LinkedIn',
        guide: 'Sets formatting, character length, emoji restraint, and hashtag density.',
      },
      {
        key: 'audience',
        label: 'Audience',
        placeholder: 'e.g. Indie founders and product builders',
        required: false,
        defaultValue: 'Professionals and creators',
        guide: 'Determines relatable framing and call-out.',
      },
      {
        key: 'tone',
        label: 'Tone',
        placeholder: 'e.g. Conversational, candid, and energetic',
        required: false,
        defaultValue: 'Conversational and punchy',
        guide: 'Prevents overly corporate stiffness on social feeds.',
      },
      {
        key: 'goal',
        label: 'Engagement Goal / CTA',
        placeholder: 'e.g. Ask followers to share their favorite workflow tip',
        required: false,
        defaultValue: 'Encourage comments and saves',
        guide: 'Questions and prompts drive algorithmic engagement.',
      },
      {
        key: 'keywords',
        label: 'Niche Topics / Hashtags',
        placeholder: 'e.g. #buildinpublic #productivity',
        required: false,
        defaultValue: '3-5 relevant niche hashtags',
        guide: 'Guides hashtag selection without stuffing irrelevant tags.',
      },
    ],
    setupGuide: [
      'Always pass {{platform}} explicitly—LinkedIn favors structured line breaks and 3-5 hashtags, X requires tight character limits, and Instagram pairs visual hooks with scannable spacing.',
      'Separate hook from caption in the JSON schema so you force the model to engineer a strong first line above the "See more" fold.',
      'Include a variations array (e.g., 2 alternative angles: bold question vs. quick list) to enable rapid A/B publishing.',
      'Include platformNotes to surface recommended posting tips or formatting cues alongside the copy.',
    ],
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        hook: {
          type: Type.STRING,
          description: 'Attention-grabbing opening line designed to stop scrolling.',
        },
        caption: {
          type: Type.STRING,
          description: 'Full ready-to-post caption including spacing and CTA.',
        },
        hashtags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3 to 6 relevant hashtags formatted with #.',
        },
        variations: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2 shorter or alternate angle variations for A/B testing.',
        },
        platformNotes: {
          type: Type.STRING,
          description: '1 concise tip on posting format or timing for the selected platform.',
        },
      },
      required: ['hook', 'caption', 'hashtags', 'variations', 'platformNotes'],
    },
  },
};

export function isValidContentType(value: unknown): value is ContentType {
  return value === 'blog' || value === 'email' || value === 'social';
}

export function renderPromptTemplate(
  template: PromptTemplateDefinition,
  rawVariables: Record<string, string | undefined>,
  customConstraint = ''
): { renderedPrompt: string; resolvedVariables: Record<string, string> } {
  const resolved: Record<string, string> = {};

  for (const field of template.variables) {
    const raw = rawVariables[field.key];
    const cleaned = typeof raw === 'string' ? raw.trim().slice(0, 2000) : '';
    resolved[field.key] = cleaned || field.defaultValue;
  }

  resolved.constraints =
    typeof customConstraint === 'string' && customConstraint.trim()
      ? customConstraint.trim().slice(0, 1000)
      : 'None';

  const renderedPrompt = template.userPromptTemplate.replace(
    /\{\{([a-zA-Z0-9_]+)\}\}/g,
    (_match, key: string) => resolved[key] ?? ''
  );

  return { renderedPrompt, resolvedVariables: resolved };
}

export function listPublicTemplateMetadata() {
  return (Object.values(CONTENT_TEMPLATES) as PromptTemplateDefinition[]).map((tpl) => ({
    id: tpl.id,
    label: tpl.label,
    description: tpl.description,
    systemInstruction: tpl.systemInstruction,
    userPromptTemplate: tpl.userPromptTemplate,
    variables: tpl.variables,
    setupGuide: tpl.setupGuide,
  }));
}
