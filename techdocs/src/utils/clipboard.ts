/**
 * Copy text to the clipboard from inside Port's plugin iframe.
 *
 * The async Clipboard API needs the host iframe to allow `clipboard-write`,
 * which isn't guaranteed, so fall back to a hidden textarea and
 * `document.execCommand("copy")`. Resolves `false` when both fail, so the
 * caller can show the text for manual copying.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* blocked by permissions policy: try the fallback */
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
