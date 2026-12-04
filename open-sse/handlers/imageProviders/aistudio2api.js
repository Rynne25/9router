import { resolveAIStudio2ApiBaseUrl } from "../../config/providers.js";

function dataUriToBlob(input) {
  if (!input || typeof input !== "string") return null;
  const match = input.match(/^data:(image\/[^;]+);base64,(.+)$/i);
  if (match) {
    return new Blob([Buffer.from(match[2], "base64")], { type: match[1] });
  }
  if (/^[A-Za-z0-9+/=]+$/.test(input) && input.length > 100 && !input.startsWith("http")) {
    return new Blob([Buffer.from(input, "base64")], { type: "image/png" });
  }
  return null;
}

function hasEditImageInput(body) {
  return Boolean(body?.image || (Array.isArray(body?.images) && body.images.length > 0));
}

const imageAdapter = {
  noAuth: true,
  buildUrl: (_model, creds, body) => {
    const origin = resolveAIStudio2ApiBaseUrl(creds);
    return hasEditImageInput(body)
      ? `${origin}/v1/images/edits`
      : `${origin}/v1/images/generations`;
  },
  buildHeaders: (creds, requestBody) => {
    const headers = {};
    if (!(typeof FormData !== "undefined" && requestBody instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }
    const token = String(creds?.apiKey || creds?.accessToken || "").trim();
    const account = String(creds?.providerSpecificData?.aistudioAccount || "").trim();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (account) headers["X-AIStudio-Account"] = account;
    return headers;
  },
  buildBody: async (model, body) => {
    const cleanModel = String(model || "gemini-nano-banana-2.1").replace(/^models\//, "");
    if (hasEditImageInput(body)) {
      const fd = new FormData();
      fd.append("model", cleanModel);
      fd.append("prompt", body.prompt);
      if (body.n !== undefined) fd.append("n", String(body.n));
      if (body.size) fd.append("size", body.size);
      if (body.quality) fd.append("quality", body.quality);
      if (body.output_format) fd.append("output_format", body.output_format);
      if (body.response_format) fd.append("response_format", body.response_format);
      const inputs = [];
      if (body.image) inputs.push(body.image);
      if (Array.isArray(body.images)) inputs.push(...body.images);
      inputs.forEach((item, idx) => {
        const blob = dataUriToBlob(item);
        if (blob) fd.append("image", blob, `image-${idx}.png`);
      });
      return fd;
    }

    const payload = {
      model: cleanModel,
      prompt: body.prompt,
      n: body.n ?? 1,
      size: body.size || "1024x1024",
    };
    if (body.quality) payload.quality = body.quality;
    if (body.output_format) payload.output_format = body.output_format;
    if (body.response_format) payload.response_format = body.response_format;
    return payload;
  },
  normalize: (responseBody) => responseBody,
};

export default imageAdapter;
