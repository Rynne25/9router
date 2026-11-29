"use client";

import { Button, Input, Modal } from "@/shared/components";

export const RELAY_PROVIDERS = {
  vercel: {
    id: "vercel",
    name: "Vercel",
    modalTitle: "Triển khai Vercel Relay",
    endpoint: "/api/proxy-pools/vercel-deploy",
    deployButtonText: "Triển khai",
    deployingButtonText: "Đang triển khai... (khoảng 1 phút)",
    boxClassName: "rounded-xl glass-well border border-sky-400/25 p-3.5 flex flex-col gap-1.5",
    guideBorderClassName: "border-sky-400/20",
    initialForm: { vercelToken: "", projectName: "vercel-relay" },
    isValid: (form) => Boolean(form?.vercelToken?.trim()),
    info: {
      title: "Vercel Relay là gì?",
      lead: "Triển khai một Edge Function lên mạng lưới Vercel làm relay proxy. Mọi yêu cầu gọi tới nhà cung cấp AI sẽ được chuyển tiếp qua Vercel để che giấu IP thật của bạn.",
      bullets: [
        "IP của bạn được thay thế bằng các IP Edge linh động của Vercel trên toàn cầu",
        "Vercel phục vụ hàng triệu ứng dụng nên các nhà cung cấp AI không chặn dải IP này",
        "Gói miễn phí: 100GB băng thông/tháng, 500.000 lượt gọi Edge",
      ],
    },
    fields: [
      {
        key: "vercelToken",
        label: "Vercel API Token",
        placeholder: "your-vercel-api-token",
        type: "password",
        hint: (
          <>
            Token chỉ dùng một lần để triển khai và không lưu trữ trên máy.{" "}
            <a
              href="https://vercel.com/account/tokens"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-300 hover:underline"
            >
              Lấy Token &rarr;
            </a>
          </>
        ),
      },
      {
        key: "projectName",
        label: "Tên dự án",
        placeholder: "my-relay",
        type: "text",
        hint: "Tên duy nhất cho dự án Vercel. Để trống sẽ tự sinh tên ngẫu nhiên.",
      },
    ],
  },
  cloudflare: {
    id: "cloudflare",
    name: "Cloudflare",
    modalTitle: "Triển khai Cloudflare Relay",
    endpoint: "/api/proxy-pools/cloudflare-deploy",
    deployButtonText: "Triển khai Worker",
    deployingButtonText: "Đang triển khai...",
    boxClassName: "rounded-xl glass-well border border-amber-400/25 p-3.5 flex flex-col gap-1.5",
    guideBorderClassName: "border-amber-400/20",
    initialForm: { accountId: "", apiToken: "", projectName: "cloudflare-relay" },
    isValid: (form) => Boolean(form?.accountId?.trim() && form?.apiToken?.trim()),
    info: {
      title: "Cloudflare Relay là gì?",
      lead: "Triển khai một Cloudflare Worker làm proxy relay trên mạng lưới Edge toàn cầu của Cloudflare.",
      bullets: [
        "Tốc độ định tuyến cao và che giấu IP thật hiệu quả qua Cloudflare Workers",
        "Gói miễn phí: 100.000 lượt yêu cầu mỗi ngày",
        "Cần Cloudflare Account ID và Workers API Token (quyền Edit Workers)",
      ],
      guide: {
        title: "Cách tạo API Token:",
        steps: [
          "Vào My Profile → API Tokens → Create Token",
          "Cuộn xuống Custom Token và bấm Get started",
          "Permissions: Account | Workers Scripts | Edit",
          "Account Resources: Include | Account | Tên Account của bạn",
          "Bấm Continue to summary → Create Token",
        ],
      },
    },
    fields: [
      {
        key: "accountId",
        label: "Account ID",
        placeholder: "your-cloudflare-account-id",
        type: "text",
        hint: "Tìm ở cột bên phải trang tổng quan Cloudflare Dashboard.",
      },
      {
        key: "apiToken",
        label: "API Token",
        placeholder: "your-cloudflare-api-token",
        type: "password",
        hint: (
          <>
            Yêu cầu quyền &quot;Workers Scripts: Edit&quot;.{" "}
            <a
              href="https://dash.cloudflare.com/profile/api-tokens"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-300 hover:underline"
            >
              Lấy Token &rarr;
            </a>
          </>
        ),
      },
      {
        key: "projectName",
        label: "Tên Worker",
        placeholder: "my-relay",
        type: "text",
        hint: "Tên duy nhất cho Cloudflare Worker.",
      },
    ],
  },
  deno: {
    id: "deno",
    name: "Deno",
    modalTitle: "Triển khai Deno Relay",
    endpoint: "/api/proxy-pools/deno-deploy",
    deployButtonText: "Triển khai Relay",
    deployingButtonText: "Đang triển khai...",
    boxClassName: "rounded-xl glass-well border border-emerald-400/25 p-3.5 flex flex-col gap-1.5",
    guideBorderClassName: "border-emerald-400/20",
    initialForm: { denoToken: "", orgDomain: "", projectName: "" },
    isValid: (form) => Boolean(form?.denoToken?.trim() && form?.orgDomain?.trim()),
    info: {
      title: "Deno Relay là gì?",
      lead: "Triển khai relay worker lên mạng lưới Edge toàn cầu của Deno Deploy.",
      bullets: [
        "Deno Deploy v2 chạy trên mạng Edge hiệu năng cao",
        "Gói miễn phí: 1 triệu request & 100GiB lưu lượng ra mỗi tháng",
        "Không giới hạn thời gian CPU cho mỗi request",
      ],
      guide: {
        title: "Cách tạo API Token:",
        steps: [
          "Vào console.deno.com",
          "Chọn Organization → Settings → Organization Tokens",
          "Tạo token mới (bắt đầu bằng ddo_)",
        ],
      },
    },
    fields: [
      {
        key: "denoToken",
        label: "Deno Deploy API Token",
        placeholder: "ddo_xxxxxxxxxxxxxxxx",
        type: "password",
        hint: "Token chỉ dùng một lần và không lưu trữ trên máy.",
      },
      {
        key: "orgDomain",
        label: "Domain tổ chức",
        placeholder: "your-org.deno.net",
        type: "text",
        hint: "URL relay sẽ có định dạng: https://my-relay.your-org.deno.net",
      },
      {
        key: "projectName",
        label: "Tên App",
        placeholder: "deno-relay",
        type: "text",
        hint: "Tên ứng dụng duy nhất. Để trống sẽ tự sinh ngẫu nhiên.",
      },
    ],
  },
  netlify: {
    id: "netlify",
    name: "Netlify",
    modalTitle: "Triển khai Netlify Relay",
    endpoint: "/api/proxy-pools/netlify-deploy",
    deployButtonText: "Triển khai",
    deployingButtonText: "Đang triển khai... (khoảng 1 phút)",
    boxClassName: "rounded-xl glass-well border border-teal-400/25 p-3.5 flex flex-col gap-1.5",
    guideBorderClassName: "border-teal-400/20",
    initialForm: { netlifyToken: "", projectName: "netlify-relay" },
    isValid: (form) => Boolean(form?.netlifyToken?.trim()),
    info: {
      title: "Netlify Relay là gì?",
      lead: "Triển khai một serverless relay function lên mạng lưới Netlify Edge.",
      bullets: [
        "Hỗ trợ streaming phản hồi với thời gian chạy tối đa 60 giây",
        "Gói miễn phí: 125.000 lượt gọi hàm và 100GB băng thông/tháng",
      ],
      guide: {
        title: "Cách tạo API Token:",
        steps: [
          "Vào User Settings → Applications → Personal access tokens",
          "Chọn New access token và tạo token",
          "Sao chép token vào ô bên dưới",
        ],
      },
    },
    fields: [
      {
        key: "netlifyToken",
        label: "Netlify API Token",
        placeholder: "nfp_xxxxxxxxxxxxxxxx",
        type: "password",
        hint: (
          <>
            Token chỉ dùng một lần và không lưu trữ trên máy.{" "}
            <a
              href="https://app.netlify.com/user/applications#personal-access-tokens"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-300 hover:underline"
            >
              Lấy Token &rarr;
            </a>
          </>
        ),
      },
      {
        key: "projectName",
        label: "Tên Site",
        placeholder: "netlify-relay",
        type: "text",
        hint: "Tên site duy nhất (chữ thường, số, dấu gạch ngang).",
      },
    ],
  },
};

export default function RelayDeployModal({
  provider,
  form = {},
  onChange,
  onDeploy,
  onClose,
  deploying = false,
}) {
  const config = provider ? RELAY_PROVIDERS[provider] : null;

  if (!config) return null;

  const isValid = config.isValid(form);

  return (
    <Modal isOpen={Boolean(provider)} title={config.modalTitle} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className={config.boxClassName}>
          <p className="text-sm font-semibold text-text-main">{config.info.title}</p>
          <p className="text-xs text-text-muted">{config.info.lead}</p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-text-muted">
            {config.info.bullets.map((bullet, idx) => (
              <li key={idx}>{bullet}</li>
            ))}
          </ul>
          {config.info.guide && (
            <div className={`mt-2 border-t pt-2 text-xs text-text-muted ${config.guideBorderClassName}`}>
              <p className="mb-1 font-semibold text-text-main">{config.info.guide.title}</p>
              <ol className="list-decimal space-y-0.5 pl-4">
                {config.info.guide.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {config.fields.map((field) => (
          <Input
            key={field.key}
            label={field.label}
            value={form[field.key] || ""}
            onChange={(e) => onChange?.(field.key, e.target.value)}
            placeholder={field.placeholder}
            hint={field.hint}
            type={field.type || "text"}
          />
        ))}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
          <Button
            fullWidth
            onClick={() => onDeploy?.(provider)}
            disabled={!isValid || deploying}
          >
            {deploying ? config.deployingButtonText : config.deployButtonText}
          </Button>
          <Button fullWidth variant="ghost" onClick={onClose} disabled={deploying}>
            Hủy
          </Button>
        </div>
      </div>
    </Modal>
  );
}
