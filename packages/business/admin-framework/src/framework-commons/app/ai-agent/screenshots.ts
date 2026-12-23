const limit = 1_000_000;

export function clipboardImages(data: DataTransfer | null) {
  const files = Array.from(data?.files ?? []).filter((file) =>
    file.type.startsWith('image/'),
  );
  if (files.length) return files;
  return Array.from(data?.items ?? []).flatMap((item) => {
    const file =
      item.kind === 'file' &&
      item.type.startsWith('image/') &&
      item.getAsFile();
    return file ? [file] : [];
  });
}

function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(new Error('无法读取截图'));
    reader.readAsDataURL(blob);
  });
}

async function encode(images: ImageBitmap[]) {
  const width = Math.max(...images.map((img) => img.width));
  const height = images.reduce((total, img) => total + img.height, 0);
  const canvas = document.createElement('canvas');
  let scale = Math.min(
    1,
    8192 / Math.max(width, height),
    Math.sqrt(16_000_000 / (width * height)),
  );
  try {
    for (let i = 0; i < 10; i++) {
      canvas.width = Math.max(1, Math.floor(width * scale));
      canvas.height = Math.max(1, Math.floor(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      let top = 0;
      for (const img of images) {
        ctx.drawImage(img, 0, top);
        top += img.height;
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', i === 0 ? 0.92 : 0.84),
      );
      if (blob && blob.size <= limit) return dataUrl(blob);
      scale *= 0.8;
    }
    throw new Error('截图压缩失败');
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function prepareImage(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    !file.size
  )
    throw new Error('请粘贴有效的 PNG、JPEG 或 WebP 图片');
  if (file.size <= limit) return dataUrl(file);
  const image = await createImageBitmap(file);
  try {
    return await encode([image]);
  } finally {
    image.close();
  }
}

// 本机连接器仅接受一张图片，按粘贴顺序纵向拼接，不发起网络请求。
export async function combineImages(urls: string[]) {
  const images: ImageBitmap[] = [];
  try {
    for (const url of urls) {
      const bytes = Uint8Array.from(
        atob(url.slice(url.indexOf(',') + 1)),
        (c) => c.charCodeAt(0),
      );
      images.push(await createImageBitmap(new Blob([bytes])));
    }
    return await encode(images);
  } finally {
    images.forEach((image) => image.close());
  }
}
