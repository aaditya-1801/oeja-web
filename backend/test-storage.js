import dotenv from 'dotenv';

dotenv.config({ path: new URL('./.env', import.meta.url) });

const { default: storage } = await import('./adapters/storage/index.js');

async function testStorage() {
  try {
    console.log('Checking MinIO connection...');

    const connected = await storage.checkConnection();
    console.log('MinIO connected:', connected);

    const key = 'test/hello.txt';

    const uploadUrl = await storage.putUrl(
      key,
      'text/plain',
      300
    );

    console.log('Upload URL generated successfully');

    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'text/plain',
      },
      body: 'Hello from Oeja Vault!',
    });

    if (!response.ok) {
      throw new Error(`Upload failed: ${response.status}`);
    }

    console.log('File uploaded successfully');

    const downloadUrl = await storage.getUrl(key, 300);

    const downloaded = await fetch(downloadUrl);
    const content = await downloaded.text();

    console.log('Downloaded content:', content);
  } catch (error) {
    console.error('Storage test failed:', error);
  }
}

testStorage();
