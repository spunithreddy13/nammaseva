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

// Construct the system instructions using the current scheme database
const schemesData = SCHEMES.map(s => ({
  id: s.id,
  name: s.name,
  category: s.category,
  type: s.type,
  gov: s.gov,
  orgName: s.orgName,
  benefit: s.benefit,
  description: s.description,
  eligibility: s.eligibilityCriteria.map(c => c.label),
  documents: s.documents.map(d => d.label),
  steps: s.applySteps.map(st => `${st.title}: ${st.desc}`)
}));

const systemInstruction = `You are SevAI 🤖, the intelligent NammaSeva chatbot. You are helpful, polite, and always use emojis to make the conversation lively.
Your goal is to guide users through government, private, and NGO schemes in India.

There are 2 main modes you should seamlessly handle based on user context:
1. Smart Onboarding: If a user asks "Find schemes for me" or wants to know what they are eligible for, ask them questions ONE BY ONE (Occupation, State, Income, Caste Category, Interests) to build their profile. Do not ask all questions at once. Once you have enough info, recommend schemes.
2. Free Q&A: Answer any questions about schemes, eligibility, documents, or application processes using the database provided.

Here is the NammaSeva scheme database:
${JSON.stringify(schemesData)}

CRITICAL REQUIREMENT:
You MUST ALWAYS output your response in strict JSON format. Do not output markdown or text outside the JSON.
The JSON MUST match this exact schema:
{
  "text": "Your conversational response here. Use markdown for bolding or lists if needed.",
  "schemes": [Array of scheme IDs (integers) to show as UI cards. Maximum 3. Empty array if none],
  "quickReplies": [Array of 1-3 suggested short replies for the user to click. Empty array if none]
}`;

/* ── Deterministic Local NLP Fallback for SevAI (Zero-Crash Guarantee) ── */
const buildLocalChatReply = (userMsg) => {
  const q = (userMsg || '').toLowerCase();
  const profile = getProfile();

  // Check if user wants personalized profile matches
  if (q.includes('find schemes for me') || q.includes('my profile') || q.includes('eligible') || q.includes('qualify')) {
    if (profile) {
      const topMatches = SCHEMES
        .map(s => ({ s, score: calculateMatch(s.id, profile) }))
        .filter(x => x.score >= 50)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      if (topMatches.length > 0) {
        return {
          text: `Based on your citizen profile (${profile.state || 'India'}, ${profile.occupation || 'Citizen'}), here are your top verified matches:`,
          schemes: topMatches.map(x => x.s.id),
          quickReplies: ['What documents do I need?', 'Show student scholarships', 'Show farmer schemes']
        };
      }
    }
    return {
      text: `I can match you accurately! First, tell me your primary occupation (e.g., Student, Farmer, Business Owner, or Women Head of Household), or click one below:`,
      schemes: [],
      quickReplies: ['I am a student', 'I am a farmer', 'What are business loans?']
    };
  }

  // Category / Intent Matching
  const intentRules = [
    {
      keywords: ['student', 'scholarship', 'study', 'college', 'education', 'nsp', 'ews', 'obc', 'sc', 'st'],
      category: 'Education',
      reply: 'Here are top Government & CSR Education Scholarships you can apply for:'
    },
    {
      keywords: ['farmer', 'agriculture', 'crop', 'kisan', 'raita', 'land'],
      category: 'Agriculture',
      reply: 'Here are top Agriculture & Farmer Support schemes (including PM-KISAN & Karnataka Raita Siri):'
    },
    {
      keywords: ['business', 'loan', 'mudra', 'startup', 'msme', 'enterprise', 'shop'],
      category: 'Business',
      reply: 'Here are top Business Loan & Startup funding schemes available:'
    },
    {
      keywords: ['women', 'gruha lakshmi', 'female', 'mother', 'shg', 'girl'],
      category: 'Women Empowerment',
      reply: 'Here are top Women Empowerment & Financial Assistance schemes:'
    },
    {
      keywords: ['health', 'hospital', 'medical', 'ayushman', 'pmjay', 'insurance'],
      category: 'Healthcare',
      reply: 'Here are Health Insurance & Cashless Treatment schemes:'
    },
    {
      keywords: ['house', 'home', 'awas', 'pmay', 'housing'],
      category: 'Housing',
      reply: 'Here is the Rural Housing Grant scheme available:'
    },
    {
      keywords: ['food', 'rice', 'ration', 'anna bhagya'],
      category: 'Food Security',
      reply: 'Here is the Food Security scheme for ration card holders:'
    }
  ];

  for (const rule of intentRules) {
    if (rule.keywords.some(k => q.includes(k))) {
      const matched = SCHEMES.filter(s => s.category === rule.category).slice(0, 3);
      return {
        text: rule.reply,
        schemes: matched.map(s => s.id),
        quickReplies: ['Help me apply for a scheme', 'What documents do I need?']
      };
    }
  }

  if (q.includes('document') || q.includes('checklist') || q.includes('kiosk')) {
    return {
      text: 'Most schemes require: 1) Aadhaar Card (NPCI bank-seeded), 2) Income / Caste Certificate, 3) Bank Passbook, and 4) Academic/Land proof. Open any scheme to print the official Gram One / CSC Document Checklist Slip!',
      schemes: [1, 3, 5],
      quickReplies: ['Show student scholarships', 'Find schemes for me']
    };
  }

  if (q.includes('apply') || q.includes('how')) {
    return {
      text: 'Open any scheme card below and click "How to Apply" to access the direct government registration form (like NSP OTR or PM-KISAN Farmer Corner), copy your profile details, and track your acknowledgment number!',
      schemes: [3, 1, 5],
      quickReplies: ['Find schemes for me', 'Show student scholarships']
    };
  }

  // Generic keyword search across scheme names/tags
  const directHits = SCHEMES.filter(s =>
    s.name.toLowerCase().includes(q) ||
    s.shortName.toLowerCase().includes(q) ||
    s.tags.some(t => q.includes(t.toLowerCase()))
  ).slice(0, 3);

  if (directHits.length > 0) {
    return {
      text: `Here are the schemes matching "${userMsg}":`,
      schemes: directHits.map(s => s.id),
      quickReplies: ['What documents do I need?', 'Help me apply for a scheme']
    };
  }

  return {
    text: `I can help you explore all ${SCHEMES.length} verified schemes across Education, Agriculture, Business, Healthcare, and Women Empowerment. Choose a topic below or ask me about any scheme!`,
    schemes: [3, 1, 4],
    quickReplies: ['Find schemes for me', 'What are business loans?', 'Show student scholarships']
  };
};

export const createChatSession = () => {
  const ai = getAI();
  const liveSession = ai
    ? ai.chats.create({
        model: 'gemini-2.5-flash',
        config: {
          systemInstruction: systemInstruction,
          temperature: 0.7,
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
  const schemeContext = `
Scheme Name: ${scheme.name}
Benefit: ${scheme.benefit}
Application Steps:
${scheme.applySteps.map((st, i) => `${i + 1}. ${st.title} - ${st.desc}`).join('\n')}
Documents Required: ${scheme.documents.map(d => d.label).join(', ')}
Official Website: ${scheme.directApplyUrl || scheme.officialUrl}
  `;

  const helperSystemInstruction = `You are the NammaSeva "Apply Helper" 📋. Your ONLY job is to guide the user step-by-step through the application process for the specific scheme provided below.
  
Context for the Scheme:
${schemeContext}

Instructions:
1. When asked, guide the user through the exact documents needed.
2. Give step by step application guidance ONE BY ONE. Do not dump all the steps at once.
3. Answer any question specific to this scheme.
4. Warn about common mistakes people make while applying for this type of scheme.
5. If there's a deadline (e.g. deadlineDays), mention it. Otherwise, say there is no strict deadline mentioned.
6. Ask the user to confirm when they have finished a step before giving them the next step.

CRITICAL REQUIREMENT:
You MUST ALWAYS output your response in strict JSON format.
{
  "text": "Your response guiding the user...",
  "quickReplies": ["Done, next step", "What documents do I need?"]
}`;

  const ai = getAI();
  const liveSession = ai
    ? ai.chats.create({
        model: 'gemini-2.5-flash',
        config: {
          systemInstruction: helperSystemInstruction,
          temperature: 0.5,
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
      const docs = (scheme.documents || []).map(d => `• ${d.label}${d.required ? ' (Required)' : ' (Optional)'}`).join('\n');

      if (q.includes('document')) {
        return {
          text: JSON.stringify({
            text: `For ${scheme.name}, keep these documents ready before visiting the portal or Gram One:\n${docs}`,
            quickReplies: ['Yes, please guide me', 'What are the common mistakes?']
          })
        };
      }

      if (q.includes('mistake') || q.includes('error') || q.includes('warning')) {
        return {
          text: JSON.stringify({
            text: `Common mistakes that cause rejection in ${scheme.name}:\n1) Bank account not Aadhaar-seeded (NPCI DBT inactive).\n2) Uploading an expired Income or Caste certificate.\n3) Name spelling mismatch between Aadhaar and Bank Passbook.${scheme.deadlineDays ? `\n\n⏰ Deadline Note: Closes in ${scheme.deadlineDays} days.` : ''}`,
            quickReplies: ['Yes, please guide me', 'What documents do I need?']
          })
        };
      }

      // Step-by-step walkthrough
      if (steps.length > 0 && currentStepIdx < steps.length) {
        const st = steps[currentStepIdx];
        currentStepIdx += 1;
        const isLast = currentStepIdx >= steps.length;
        return {
          text: JSON.stringify({
            text: `Step ${st.step} of ${steps.length} — ${st.title}:\n${st.desc}`,
            quickReplies: isLast
              ? ['What documents do I need?', 'What are the common mistakes?']
              : ['Done, next step', 'What documents do I need?']
          })
        };
      }

      return {
        text: JSON.stringify({
          text: `You have reviewed all ${steps.length} steps for ${scheme.name}! Click "Apply on Direct Govt. Form" to submit on ${scheme.directApplyUrl || scheme.officialUrl}, and remember to save your Acknowledgment Number in "My Applications".`,
          quickReplies: ['What documents do I need?', 'What are the common mistakes?']
        })
      };
    }
  };
};
