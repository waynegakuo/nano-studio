import {inject, Injectable, signal} from '@angular/core';
import {Functions, httpsCallable} from '@angular/fire/functions';
import { mapToFriendlyError } from '../error/error-mapper';

interface ImageGenerationOutput {
  base64ImageResult: string;
}

@Injectable({
  providedIn: 'root'
})
export class AiService {
  private readonly functions = inject(Functions);

  error = signal<string | null>(null);
  resultImageURL = signal<string | null>(null);

  async generateContent(prompt: string, base64Images: string[]): Promise<string> {
    this.error.set(null); // Clear previous errors

    try {
      const generateImage = httpsCallable<{ prompt: string, base64Images: string[] }, ImageGenerationOutput>(this.functions, 'generateImageFlow');
      const response = await generateImage({ prompt, base64Images });

      const base64ImageResult = response.data.base64ImageResult;

      if(!base64ImageResult) {
        const msg = 'We could not create an image from that. Try a simpler prompt or a different photo.';
        this.error.set(msg);
        console.error("Firebase function response missing image data:", response);
        return "";
      }

      const imageURL = `data:image/png;base64,${base64ImageResult}`;
      this.resultImageURL.set(imageURL);
      return imageURL;

    }
    catch (e: unknown) {
      console.error('Firebase function call error: ', e);
      const msg = mapToFriendlyError(e, 'Failed to generate image. Please try again.');
      this.error.set(msg);
      return "";
    }
  }
}
