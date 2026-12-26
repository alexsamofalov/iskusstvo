/* eslint-disable */
import * as types from './graphql';



/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  fragment SalonPainting on Painting {\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n": typeof types.SalonPaintingFragmentDoc,
    "\n  fragment SalonTrack on MusicTrack {\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n": typeof types.SalonTrackFragmentDoc,
    "\n  fragment SalonPoem on Poem {\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n": typeof types.SalonPoemFragmentDoc,
    "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        slug\n        title\n        description\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          name\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n": typeof types.SalonDocument,
    "\n  query Pairing($painting: String!) {\n    pairsWith(painting: $painting) {\n      track {\n        ...SalonTrack\n      }\n    }\n  }\n": typeof types.PairingDocument,
};
const documents: Documents = {
    "\n  fragment SalonPainting on Painting {\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n": types.SalonPaintingFragmentDoc,
    "\n  fragment SalonTrack on MusicTrack {\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n": types.SalonTrackFragmentDoc,
    "\n  fragment SalonPoem on Poem {\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n": types.SalonPoemFragmentDoc,
    "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        slug\n        title\n        description\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          name\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n": types.SalonDocument,
    "\n  query Pairing($painting: String!) {\n    pairsWith(painting: $painting) {\n      track {\n        ...SalonTrack\n      }\n    }\n  }\n": types.PairingDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SalonPainting on Painting {\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n"): typeof import('./graphql').SalonPaintingFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SalonTrack on MusicTrack {\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n"): typeof import('./graphql').SalonTrackFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SalonPoem on Poem {\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n"): typeof import('./graphql').SalonPoemFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        slug\n        title\n        description\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          name\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n"): typeof import('./graphql').SalonDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Pairing($painting: String!) {\n    pairsWith(painting: $painting) {\n      track {\n        ...SalonTrack\n      }\n    }\n  }\n"): typeof import('./graphql').PairingDocument;


export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}
