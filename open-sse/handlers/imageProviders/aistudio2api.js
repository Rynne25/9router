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
    const cleanModel = String(model || "gemini-nano-banana-3").replace(/^models\//, "");
    if (hasEditImageInput(body)) {
      const fd = new FormData();
      fd.append("model", cleanModel);
      fd.append("prompt", body.prompt);
      if (body.n !== undefined) fd.append("n", String(body.n));
      if (body.size) fd.append("size", body.size);
      if (body.quality) fd.append("quality", body.quality);
      if (body.output_format) fd.append("output_format", body.output_format);
      if (body.output_compression !== undefined) fd.append("output_compression", String(body.output_compression));
      if (body.response_format) fd.append("response_format", body.response_format);
      if (body.background) fd.append("background", body.background);
      if (body.complexity) fd.append("complexity", body.complexity);
      if (body.frame_count !== undefined) fd.append("frame_count", String(body.frame_count));
      if (body.mask) {
        const maskBlob = dataUriToBlob(body.mask);
        if (maskBlob) fd.append("mask", maskBlob, "mask.png");
      }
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
    };
    if (body.size) payload.size = body.size;
    else if (String(body.output_format || "").toLowerCase() !== "gif") payload.size = "1024x1024";
    if (body.quality) payload.quality = body.quality;
    if (body.output_format) payload.output_format = body.output_format;
    if (body.output_compression !== undefined) payload.output_compression = body.output_compression;
    if (body.response_format) payload.response_format = body.response_format;
    if (body.background) payload.background = body.background;
    if (body.complexity) payload.complexity = body.complexity;
    if (body.frame_count !== undefined) payload.frame_count = body.frame_count;
    return payload;
  },
  normalize: (responseBody) => responseBody,
};

export default imageAdapter;
