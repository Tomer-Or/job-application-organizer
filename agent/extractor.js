import OpenAI from 'openai';

const MODEL = 'gpt-4o-mini';
const MAX_TOKENS = 512;
const MAX_INPUT_CHARS = 8000;

const SYSTEM_PROMPT = `You analyze WhatsApp messages from a student referral group and decide whether each message is a real job/internship opening or referral opportunity.

If the message describes a job opening, internship, or referral being offered, call the record_job tool with is_job=true and the extracted fields.

If the message is anything else — questions, replies, social chatter, links without context, memes, "+1", "thanks", "anyone hiring?" — call record_job with is_job=false and omit the other fields.

Be strict. Only flag as a job when there is a clear role being offered (a company hiring or a referrer offering to refer for a specific role).

Categorize each job into exactly one of:
- Software — SWE, backend, frontend, full-stack, ML, data, DevOps, security
- Hardware — chip design, embedded, electrical, mechanical, robotics
- Product — PM, design, UX, business, ops, marketing
- Other — anything that doesn't cleanly fit the above

For location, prefer the city. Use "Remote" or "Hybrid" if the message states that. If unclear, give your best guess from context or use "Unknown".`;

const TOOL = {
  type: 'function',
  function: {
    name: 'record_job',
    description:
      'Record the result of analyzing a WhatsApp message. Always call exactly once. Set is_job=true and fill the other fields when the message is a real job/internship/referral posting; set is_job=false otherwise.',
    parameters: {
      type: 'object',
      properties: {
        is_job: {
          type: 'boolean',
          description: 'true only for genuine job/internship/referral postings.',
        },
        title: { type: 'string', description: 'Job title or role being offered.' },
        company: { type: 'string', description: 'Company name.' },
        location: {
          type: 'string',
          description: 'City, "Remote", "Hybrid", or "Unknown".',
        },
        category: {
          type: 'string',
          enum: ['Software', 'Hardware', 'Product', 'Other'],
        },
        application_link: {
          type: 'string',
          description: 'Application URL if present in the message, otherwise empty string.',
        },
      },
      required: ['is_job'],
    },
  },
};

let client;
function getClient() {
  if (!client) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is not set');
    }
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return client;
}

/**
 * Sends a WhatsApp message body to OpenAI. Returns extracted job fields if it
 * looks like a job posting, or null if it does not (or on any failure).
 */
function cleanString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function safeHttpUrl(value) {
  const s = cleanString(value);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function extractJob(messageBody) {
  if (!messageBody || !messageBody.trim()) return null;
  const input =
    messageBody.length > MAX_INPUT_CHARS ? messageBody.slice(0, MAX_INPUT_CHARS) : messageBody;

  let response;
  try {
    response = await getClient().chat.completions.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: input },
      ],
      tools: [TOOL],
      tool_choice: { type: 'function', function: { name: 'record_job' } },
    });
  } catch (err) {
    console.error('[extractor] OpenAI API error:', err.message);
    return null;
  }

  const toolCall = response.choices?.[0]?.message?.tool_calls?.[0];
  if (!toolCall || toolCall.function?.name !== 'record_job') return null;

  let data;
  try {
    data = JSON.parse(toolCall.function.arguments);
  } catch {
    return null;
  }

  if (data.is_job !== true) return null;

  return {
    title: cleanString(data.title),
    company: cleanString(data.company),
    location: cleanString(data.location),
    category: ['Software', 'Hardware', 'Product', 'Other'].includes(data.category)
      ? data.category
      : 'Other',
    application_link: safeHttpUrl(data.application_link),
  };
}
