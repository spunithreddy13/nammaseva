import { GoogleGenAI } from '@google/genai';
import { SCHEMES } from '../data/schemes';
import { getProfile, calculateMatch } from './userStore';

const rawApiKey = import.meta.env.VITE_GEMINI_API_KEY;
const hasValidGeminiKey = Boolean(
  rawApiKey &&
  rawApiKey !== 'your-gemini-api-key-here' &&
  rawApiKey.length > 20
);

let aiInstance = null;
const getAI = () => {
  if (!hasValidGeminiKey) return null;
  if (!aiInstance) {
    try {
      aiInstance = new GoogleGenAI({ apiKey: rawApiKey });
    } catch {
      return null;
    }
  }
  return aiInstance;
};

// Concise scheme summary for AI context
const schemesData = SCHEMES.map(s => ({
  id: s.id,
  name: s.name,
  shortName: s.shortName,
  category: s.category,
  gov: s.gov,
  benefit: s.benefit,
  benefitBreakdown: s.benefitBreakdown,
  eligibility: s.eligibilityCriteria.map(c => c.label),
  documents: s.documents.filter(d => d.required).map(d => d.label),
  applyUrl: s.directApplyUrl || s.officialUrl,
  helpline: s.helpline,
  email: s.email,
  steps: s.applySteps.map(st => `${st.step}. ${st.title}: ${st.desc}`)
}));

const systemInstruction = `You are SevAI, a helpful citizen assistant on NammaSeva.

STRICT REPLY RULES:
1. Answer ONLY what the user specifically asked. Do NOT dump extra info, unrelated schemes, or long paragraphs.
2. Keep replies very short, simple, and easy to understand (maximum 2-3 short sentences or 3 concise bullet points).
3. Use plain everyday language — avoid complex legal/technical words.
4. Only include scheme IDs in "schemes" if the user asked to find/show/recommend schemes. For general or single-detail questions (like documents, helpline, amount), keep "schemes" empty [].
5. Never invent phone numbers, emails, or URLs — use ONLY the exact verified database below.

Database:
${JSON.stringify(schemesData)}

Output ONLY valid JSON matching:
{
  "text": "Short, direct, easy-to-understand answer",
  "schemes": [],
  "quickReplies": ["1-2 short relevant follow-ups"]
}`;

/* ── Find if user mentioned a specific scheme ── */
const findMentionedScheme = (q) => {
  const aliases = [
    { keys: ['pm kisan', 'pm-kisan', 'pmkisan', 'kisan samman'], id: 1 },
    { keys: ['raita siri', 'raitha siri'], id: 2 },
    { keys: ['nsp', 'national scholarship'], id: 3 },
    { keys: ['ayushman', 'pmjay', 'arogya'], id: 4 },
    { keys: ['gruha lakshmi', 'gruhalakshmi'], id: 5 },
    { keys: ['mudra', 'shishu'], id: 6 },
    { keys: ['awas', 'pmay', 'housing'], id: 7 },
    { keys: ['anna bhagya', 'annabhagya', 'rice'], id: 8 },
    { keys: ['pm-usp', 'pm usp', 'central sector'], id: 9 },
    { keys: ['ambedkar', 'csis', 'interest subsidy'], id: 10 },
    { keys: ['yasasvi', 'yashasvi'], id: 11 },
    { keys: ['overseas', 'abroad'], id: 12 },
    { keys: ['ssp', 'vidyasiri', 'karnataka scholarship'], id: 13 },
    { keys: ['vidyalaxmi', 'vidya laxmi', 'education loan'], id: 14 },
    { keys: ['yuva nidhi', 'yuvanidhi', 'unemployed'], id: 15 },
    { keys: ['sbi', 'kisan credit', 'kcc'], id: 101 },
    { keys: ['hdfc', 'msme'], id: 102 },
    { keys: ['star health', 'sanjeevani'], id: 103 },
    { keys: ['startup', 'seed fund', 'sisfs'], id: 104 },
    { keys: ['tata'], id: 105 },
    { keys: ['infosys'], id: 106 },
    { keys: ['rang de', 'rangde'], id: 107 },
    { keys: ['pratham'], id: 108 },
    { keys: ['grameen'], id: 109 },
    { keys: ['wipro'], id: 110 },
  ];

  for (const item of aliases) {
    if (item.keys.some(k => q.includes(k))) {
      return SCHEMES.find(s => s.id === item.id) || null;
    }
  }
  return SCHEMES.find(s => q.includes(s.shortName.toLowerCase())) || null;
};

/* ── Focused Local Fallback (Simple, Direct, Zero Unwanted Data) ── */
const buildLocalChatReply = (userMsg) => {
  const q = (userMsg || '').toLowerCase().trim();
  const profile = getProfile();
  const targetScheme = findMentionedScheme(q);

  // 1. User asked about a SPECIFIC scheme -> answer ONLY what they asked about it!
  if (targetScheme) {
    const portal = targetScheme.directApplyUrl || targetScheme.officialUrl;

    if (q.includes('doc') || q.includes('paper') || q.includes('certificate')) {
      const reqDocs = targetScheme.documents.filter(d => d.required).map(d => d.label);
      return {
        text: `Documents needed for ${targetScheme.shortName}:\n• ${reqDocs.join('\n• ')}`,
        schemes: [],
        quickReplies: [`How to apply for ${targetScheme.shortName}?`, `Helpline for ${targetScheme.shortName}`]
      };
    }

    if (q.includes('eligib') || q.includes('qualif') || q.includes('who can') || q.includes('criteria')) {
      const rules = targetScheme.eligibilityCriteria.slice(0, 3).map(c => c.label);
      return {
        text: `Who can apply for ${targetScheme.shortName}:\n• ${rules.join('\n• ')}`,
        schemes: [],
        quickReplies: [`Documents for ${targetScheme.shortName}`, `Apply link for ${targetScheme.shortName}`]
      };
    }

    if (q.includes('benefit') || q.includes('money') || q.includes('amount') || q.includes('how much') || q.includes('get')) {
      return {
        text: `${targetScheme.shortName} gives ${targetScheme.benefit} (${targetScheme.benefitBreakdown}).`,
        schemes: [],
        quickReplies: [`Who is eligible for ${targetScheme.shortName}?`, `Documents for ${targetScheme.shortName}`]
      };
    }

    if (q.includes('phone') || q.includes('helpline') || q.includes('call') || q.includes('contact') || q.includes('email')) {
      const parts = [];
      if (targetScheme.helpline) parts.push(`Helpline: ${targetScheme.helpline}`);
      if (targetScheme.email) parts.push(`Email: ${targetScheme.email}`);
      parts.push(`Official Portal: ${portal}`);
      return {
        text: `${targetScheme.shortName} Official Contact:\n${parts.join('\n')}`,
        schemes: [],
        quickReplies: [`How to apply for ${targetScheme.shortName}?`]
      };
    }

    if (q.includes('apply') || q.includes('link') || q.includes('website') || q.includes('portal') || q.includes('step') || q.includes('how')) {
      const topSteps = targetScheme.applySteps.slice(0, 3).map(s => `${s.step}. ${s.title}`).join('\n');
      return {
        text: `To apply for ${targetScheme.shortName}:\n${topSteps}\n\nOfficial Link: ${portal}`,
        schemes: [targetScheme.id],
        quickReplies: [`Documents for ${targetScheme.shortName}`, `Helpline for ${targetScheme.shortName}`]
      };
    }

    // Simple 2-line overview of that specific scheme
    return {
      text: `${targetScheme.name}: ${targetScheme.benefit} (${targetScheme.benefitBreakdown}). Tap below to check eligibility or apply.`,
      schemes: [targetScheme.id],
      quickReplies: [`Documents for ${targetScheme.shortName}`, `Who is eligible for ${targetScheme.shortName}?`]
    };
  }

  // 2. User wants personalized matches
  if (q.includes('find schemes for me') || q.includes('for me') || q.includes('my profile') || q.includes('am i eligible')) {
    if (profile) {
      const topMatches = SCHEMES
        .map(s => ({ s, score: calculateMatch(s.id, profile) }))
        .filter(x => x.score >= 50)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      if (topMatches.length > 0) {
        return {
          text: `Based on your profile (${profile.state || 'India'}, ${profile.occupation || 'Citizen'}), these ${topMatches.length} schemes fit you best:`,
          schemes: topMatches.map(x => x.s.id),
          quickReplies: ['What documents do I need?', 'How do I apply?']
        };
      }
    }
    return {
      text: 'Tell me what you do (Student, Farmer, Business, or Woman) so I can show matching schemes.',
      schemes: [],
      quickReplies: ['I am a student', 'I am a farmer', 'What are business loans?']
    };
  }

  // 3. Broad Category Requests -> concise 1-line reply + matching cards
  const categoryRules = [
    { keys: ['student', 'scholarship', 'study', 'college', 'education'], cat: 'Education', label: 'Education Scholarships' },
    { keys: ['farmer', 'agriculture', 'crop', 'farming'], cat: 'Agriculture', label: 'Farmer Schemes' },
    { keys: ['business', 'loan', 'startup', 'msme', 'shop'], cat: 'Business', label: 'Business Loan Schemes' },
    { keys: ['women', 'female', 'mother', 'lady'], cat: 'Women Empowerment', label: 'Women Welfare Schemes' },
    { keys: ['health', 'hospital', 'medical', 'insurance'], cat: 'Healthcare', label: 'Health Schemes' },
    { keys: ['house', 'home', 'housing'], cat: 'Housing', label: 'Housing Schemes' },
    { keys: ['food', 'ration', 'rice'], cat: 'Food Security', label: 'Food Security Schemes' }
  ];

  for (const rule of categoryRules) {
    if (rule.keys.some(k => q.includes(k))) {
      const matched = SCHEMES.filter(s => s.category === rule.cat).slice(0, 3);
      return {
        text: `Here are the top ${rule.label}:`,
        schemes: matched.map(s => s.id),
        quickReplies: [`Documents for ${matched[0]?.shortName}`]
      };
    }
  }

  // 4. General single questions
  if (q.includes('doc') || q.includes('paper')) {
    return {
      text: 'Common required documents: Aadhaar Card, Bank Passbook, Income/Caste Certificate, and Ration Card. Ask me about a specific scheme for its exact list!',
      schemes: [],
      quickReplies: ['Documents for PM-KISAN', 'Documents for NSP Scholarship']
    };
  }

  if (q.includes('apply') || q.includes('how')) {
    return {
      text: 'Open any scheme card, verify your eligibility tab, print the Gram One checklist slip, and click "Apply on Official Portal" to go straight to the registration form.',
      schemes: [],
      quickReplies: ['Find schemes for me', 'Show student scholarships']
    };
  }

  if (q.includes('hi') || q.includes('hello') || q.includes('namaste')) {
    return {
      text: 'Namaste! Tell me which scheme you want to check (e.g., PM-KISAN, Gruha Lakshmi, NSP Scholarship) or ask what you need.',
      schemes: [],
      quickReplies: ['Find schemes for me', 'Show student scholarships', 'Show farmer schemes']
    };
  }

  return {
    text: 'Please ask a specific question — for example: "Documents for Gruha Lakshmi", "PM-KISAN helpline", or "Show student scholarships".',
    schemes: [],
    quickReplies: ['Find schemes for me', 'Show student scholarships', 'Show farmer schemes']
  };
};

export const createChatSession = () => {
  const ai = getAI();
  const liveSession = ai
    ? ai.chats.create({
        model: 'gemini-2.5-flash',
        config: {
          systemInstruction: systemInstruction,
          temperature: 0.3,
          responseMimeType: 'application/json'
        }
      })
    : null;

  return {
    sendMessage: async ({ message }) => {
      if (liveSession) {
        try {
          return await liveSession.sendMessage({ message });
        } catch (err) {
          console.warn('Gemini live session fallback triggered:', err);
        }
      }
      const fallback = buildLocalChatReply(message);
      return { text: JSON.stringify(fallback) };
    }
  };
};

export const createApplyHelperSession = (scheme) => {
  const portalUrl = scheme.directApplyUrl || scheme.officialUrl;
  const schemeContext = `
Scheme: ${scheme.name}
Benefit: ${scheme.benefit}
Official Helpline: ${scheme.helpline || 'Available on portal'}
Official Email: ${scheme.email || 'None'}
Direct Apply Portal: ${portalUrl}
Required Documents: ${scheme.documents.map(d => `${d.label}${d.required ? ' (Required)' : ' (Optional)'}`).join(', ')}
Steps:
${scheme.applySteps.map(st => `${st.step}. ${st.title}: ${st.desc}`).join('\n')}
  `;

  const helperSystemInstruction = `You are NammaSeva Apply Helper for ${scheme.name}.

STRICT RULES:
1. Answer ONLY what the user asks — do NOT add unwanted text or dump all steps at once.
2. Keep every answer short (2-3 crisp sentences or short bullet points) in simple everyday English.
3. If guiding through steps, show ONLY ONE step at a time and ask if they are ready for the next.

Context:
${schemeContext}

Output ONLY strict JSON:
{
  "text": "Short, direct answer",
  "quickReplies": ["Done, next step", "Required documents"]
}`;

  const ai = getAI();
  const liveSession = ai
    ? ai.chats.create({
        model: 'gemini-2.5-flash',
        config: {
          systemInstruction: helperSystemInstruction,
          temperature: 0.3,
          responseMimeType: 'application/json'
        }
      })
    : null;

  let currentStepIdx = 0;

  return {
    sendMessage: async ({ message }) => {
      if (liveSession) {
        try {
          return await liveSession.sendMessage({ message });
        } catch (err) {
          console.warn('ApplyHelper fallback triggered:', err);
        }
      }

      const q = (message || '').toLowerCase();
      const steps = scheme.applySteps || [];
      const reqDocs = (scheme.documents || []).filter(d => d.required).map(d => `• ${d.label}`).join('\n');

      if (q.includes('document') || q.includes('paper')) {
        return {
          text: JSON.stringify({
            text: `Required documents for ${scheme.shortName}:\n${reqDocs}`,
            quickReplies: ['Start step-by-step guide', 'Common mistakes to avoid']
          })
        };
      }

      if (q.includes('mistake') || q.includes('reject') || q.includes('avoid')) {
        return {
          text: JSON.stringify({
            text: `Avoid these 3 mistakes:\n• Ensure Aadhaar is linked to your bank account (NPCI DBT).\n• Check name spelling matches across Aadhaar and Passbook.\n• Upload valid/unexpired certificates.`,
            quickReplies: ['Done, next step', 'Required documents']
          })
        };
      }

      if (q.includes('helpline') || q.includes('contact') || q.includes('phone') || q.includes('email')) {
        const lines = [];
        if (scheme.helpline) lines.push(`Helpline: ${scheme.helpline}`);
        if (scheme.email) lines.push(`Email: ${scheme.email}`);
        lines.push(`Portal: ${portalUrl}`);
        return {
          text: JSON.stringify({
            text: lines.join('\n'),
            quickReplies: ['Done, next step', 'Required documents']
          })
        };
      }

      if (q.includes('benefit') || q.includes('amount') || q.includes('money')) {
        return {
          text: JSON.stringify({
            text: `${scheme.shortName} gives ${scheme.benefit} (${scheme.benefitBreakdown}).`,
            quickReplies: ['Start step-by-step guide', 'Required documents']
          })
        };
      }

      // Single step at a time
      if (steps.length > 0 && currentStepIdx < steps.length) {
        const st = steps[currentStepIdx];
        currentStepIdx += 1;
        const isLast = currentStepIdx >= steps.length;
        return {
          text: JSON.stringify({
            text: `Step ${st.step}/${steps.length} — ${st.title}: ${st.desc}`,
            quickReplies: isLast
              ? ['Required documents', 'Common mistakes to avoid']
              : ['Done, next step', 'Required documents']
          })
        };
      }

      return {
        text: JSON.stringify({
          text: `All ${steps.length} steps complete! Open ${portalUrl} to submit your form and save your reference number in My Applications.`,
          quickReplies: ['Required documents', 'Official helpline']
        })
      };
    }
  };
};
