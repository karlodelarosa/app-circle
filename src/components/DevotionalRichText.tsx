import { PortableText, type PortableTextComponents } from "@portabletext/react";
import { devotionalImageUrl, type DevotionalImage, type RichText } from "../services/devotionals";
import "./devotionals.css";

export function DevotionalFigure({ image }: { image?: DevotionalImage }) {
  const url = devotionalImageUrl(image);
  if (!url) return null;
  return <figure><img src={url} alt={image?.alt || ""} loading="lazy" />{image?.caption && <figcaption>{image.caption}</figcaption>}</figure>;
}
const components: Partial<PortableTextComponents> = {
  block: {
    h2: ({ value, children }) => <h2 id={value._key ? `devotional-${value._key}` : undefined}>{children}</h2>,
    h3: ({ value, children }) => <h3 id={value._key ? `devotional-${value._key}` : undefined}>{children}</h3>,
    h4: ({ value, children }) => <h4 id={value._key ? `devotional-${value._key}` : undefined}>{children}</h4>,
  },
  types: {
    image: ({ value }) => <DevotionalFigure image={value} />,
    reference: ({ value }) => <DevotionalFigure image={value.image} />,
  },
  marks: {
    link: ({ value, children }) => {
      const href = value?.href as string | undefined;
      return href && /^(https?:\/\/|mailto:|tel:)/i.test(href)
        ? <a href={href} rel="noopener noreferrer">{children}</a> : <>{children}</>;
    },
  },
};
export function DevotionalRichText({ value }: { value?: RichText }) {
  if (!value) return null;
  return <div className="devotional-rich-text">{typeof value === "string"
    ? value.split(/\n\s*\n/).map((paragraph, index) => <p key={index} className="whitespace-pre-line">{paragraph}</p>)
    : <PortableText value={value} components={components} />}</div>;
}
