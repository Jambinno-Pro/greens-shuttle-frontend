import React from 'react';
import SectionTitle from './SectionTitle';
import './Gallery.css';

const galleryImages = [
  {
    src: '/images/gallery/gallery-1.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-2.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-3.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-4.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-5.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-6.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-7.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
  {
    src: '/images/gallery/gallery-8.jpg',
    alt: 'Greens Transport and Shuttle Services',
  },
];

export default function Gallery() {
  return (
    <section className="home-gallery-section">
      <div className="home-gallery-container">
        <SectionTitle
          eyebrow="OUR GALLERY"
          title="Moments From The Journey"
          text="Take a look at some of the journeys, experiences and destinations we have shared with our clients."
        />

        <div className="home-gallery-grid">
          {galleryImages.map((image, index) => (
            <div className="home-gallery-card" key={index}>
              <img src={image.src} alt={image.alt} loading="lazy" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
