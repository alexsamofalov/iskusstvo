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
    "\n  query Me {\n    me {\n      id\n      name\n      email\n      emailVerified\n      country\n      avatar\n      hasPassword\n      providers\n    }\n  }\n": typeof types.MeDocument,
    "\n  query ArtistPage($slug: String!) {\n    artist(slug: $slug) {\n      id\n      slug\n      name\n      birthYear\n      deathYear\n      biography\n      professions {\n        slug\n        name\n      }\n      images {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n      paintings {\n        slug\n        name\n        medium\n        year {\n          from\n          to\n          circa\n        }\n        image {\n          dominantColor\n          ratio\n          urls {\n            desktopThumb\n            image\n          }\n        }\n      }\n      musicTracks {\n        ...SalonTrack\n      }\n      poems {\n        ...SalonPoem\n      }\n      novels {\n        slug\n        title\n        year {\n          from\n          to\n          circa\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n    }\n  }\n": typeof types.ArtistPageDocument,
    "\n  query Painting($slug: String!) {\n    painting(slug: $slug) {\n      ...SalonPainting\n      inventoryNumber\n      dimensions {\n        heightCm\n        widthCm\n      }\n      museum {\n        name\n      }\n      moods {\n        slug\n        name\n      }\n      styles {\n        slug\n        name\n      }\n      artists {\n        slug\n        birthYear\n        deathYear\n      }\n    }\n  }\n": typeof types.PaintingDocument,
    "\n  query Pairing($painting: String!) {\n    pairsWith(painting: $painting) {\n      mood {\n        slug\n        name\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        slug\n        title\n        artists {\n          name\n        }\n      }\n    }\n  }\n": typeof types.PairingDocument,
    "\n  query Gallery($mood: String, $style: String, $first: Int!, $offset: Int!) {\n    gallery(mood: $mood, style: $style, first: $first, offset: $offset) {\n      total\n      featured {\n        ...SalonPainting\n      }\n      paintings {\n        ...SalonPainting\n      }\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      styles {\n        works\n        term {\n          slug\n          name\n        }\n      }\n    }\n  }\n": typeof types.GalleryDocument,
    "\n  query Library($mood: String, $first: Int!) {\n    library(mood: $mood, first: $first) {\n      novelTotal\n      poemTotal\n      moods {\n        works\n        mood {\n          slug\n          name\n        }\n      }\n      novels {\n        slug\n        title\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          name\n        }\n        image {\n          dominantColor\n          ratio\n          urls {\n            desktopThumb\n          }\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      poems {\n        ...SalonPoem\n      }\n    }\n  }\n": typeof types.LibraryDocument,
    "\n  query Listening($mood: String, $composer: String) {\n    listening(mood: $mood, composer: $composer, first: 40) {\n      total\n      composers {\n        tracks\n        artist {\n          slug\n          name\n          images {\n            dominantColor\n            urls {\n              desktopThumb\n            }\n          }\n        }\n      }\n      moods {\n        tracks\n        mood {\n          slug\n          name\n        }\n      }\n      tracks {\n        ...SalonTrack\n      }\n    }\n  }\n": typeof types.ListeningDocument,
    "\n  query PaintingFor($track: String!) {\n    paintingFor(track: $track) {\n      slug\n      name\n      artists {\n        name\n      }\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n": typeof types.PaintingForDocument,
    "\n  query PoemPage($slug: String!) {\n    poem(slug: $slug) {\n      ...SalonPoem\n      description\n      moods {\n        slug\n        name\n      }\n    }\n  }\n": typeof types.PoemPageDocument,
    "\n  query ReaderBook($slug: String!) {\n    book(slug: $slug) {\n      slug\n      title\n      year {\n        from\n        to\n        circa\n      }\n      cover {\n        dominantColor\n        urls {\n          desktopThumb\n        }\n      }\n      file {\n        url\n        format\n        status\n      }\n      contents {\n        novel {\n          title\n          year {\n            from\n            to\n            circa\n          }\n          artists {\n            name\n          }\n        }\n      }\n    }\n  }\n": typeof types.ReaderBookDocument,
    "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        id\n        slug\n        title\n        description\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          slug\n          name\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n": typeof types.SalonDocument,
    "\n  fragment SalonPainting on Painting {\n    id\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n": typeof types.SalonPaintingFragmentDoc,
    "\n  fragment SalonTrack on MusicTrack {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n": typeof types.SalonTrackFragmentDoc,
    "\n  fragment SalonPoem on Poem {\n    id\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n": typeof types.SalonPoemFragmentDoc,
    "\n  query WorkStates($items: [WorkRefInput!]!) {\n    me {\n      id\n    }\n    workStates(items: $items) {\n      kind\n      id\n      likes\n      liked\n      favorited\n    }\n  }\n": typeof types.WorkStatesDocument,
    "\n  mutation Like($item: WorkRefInput!) {\n    like(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": typeof types.LikeDocument,
    "\n  mutation Unlike($item: WorkRefInput!) {\n    unlike(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": typeof types.UnlikeDocument,
    "\n  mutation Favorite($item: WorkRefInput!) {\n    favorite(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": typeof types.FavoriteDocument,
    "\n  mutation Unfavorite($item: WorkRefInput!) {\n    unfavorite(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": typeof types.UnfavoriteDocument,
};
const documents: Documents = {
    "\n  query Me {\n    me {\n      id\n      name\n      email\n      emailVerified\n      country\n      avatar\n      hasPassword\n      providers\n    }\n  }\n": types.MeDocument,
    "\n  query ArtistPage($slug: String!) {\n    artist(slug: $slug) {\n      id\n      slug\n      name\n      birthYear\n      deathYear\n      biography\n      professions {\n        slug\n        name\n      }\n      images {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n      paintings {\n        slug\n        name\n        medium\n        year {\n          from\n          to\n          circa\n        }\n        image {\n          dominantColor\n          ratio\n          urls {\n            desktopThumb\n            image\n          }\n        }\n      }\n      musicTracks {\n        ...SalonTrack\n      }\n      poems {\n        ...SalonPoem\n      }\n      novels {\n        slug\n        title\n        year {\n          from\n          to\n          circa\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n    }\n  }\n": types.ArtistPageDocument,
    "\n  query Painting($slug: String!) {\n    painting(slug: $slug) {\n      ...SalonPainting\n      inventoryNumber\n      dimensions {\n        heightCm\n        widthCm\n      }\n      museum {\n        name\n      }\n      moods {\n        slug\n        name\n      }\n      styles {\n        slug\n        name\n      }\n      artists {\n        slug\n        birthYear\n        deathYear\n      }\n    }\n  }\n": types.PaintingDocument,
    "\n  query Pairing($painting: String!) {\n    pairsWith(painting: $painting) {\n      mood {\n        slug\n        name\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        slug\n        title\n        artists {\n          name\n        }\n      }\n    }\n  }\n": types.PairingDocument,
    "\n  query Gallery($mood: String, $style: String, $first: Int!, $offset: Int!) {\n    gallery(mood: $mood, style: $style, first: $first, offset: $offset) {\n      total\n      featured {\n        ...SalonPainting\n      }\n      paintings {\n        ...SalonPainting\n      }\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      styles {\n        works\n        term {\n          slug\n          name\n        }\n      }\n    }\n  }\n": types.GalleryDocument,
    "\n  query Library($mood: String, $first: Int!) {\n    library(mood: $mood, first: $first) {\n      novelTotal\n      poemTotal\n      moods {\n        works\n        mood {\n          slug\n          name\n        }\n      }\n      novels {\n        slug\n        title\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          name\n        }\n        image {\n          dominantColor\n          ratio\n          urls {\n            desktopThumb\n          }\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      poems {\n        ...SalonPoem\n      }\n    }\n  }\n": types.LibraryDocument,
    "\n  query Listening($mood: String, $composer: String) {\n    listening(mood: $mood, composer: $composer, first: 40) {\n      total\n      composers {\n        tracks\n        artist {\n          slug\n          name\n          images {\n            dominantColor\n            urls {\n              desktopThumb\n            }\n          }\n        }\n      }\n      moods {\n        tracks\n        mood {\n          slug\n          name\n        }\n      }\n      tracks {\n        ...SalonTrack\n      }\n    }\n  }\n": types.ListeningDocument,
    "\n  query PaintingFor($track: String!) {\n    paintingFor(track: $track) {\n      slug\n      name\n      artists {\n        name\n      }\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n": types.PaintingForDocument,
    "\n  query PoemPage($slug: String!) {\n    poem(slug: $slug) {\n      ...SalonPoem\n      description\n      moods {\n        slug\n        name\n      }\n    }\n  }\n": types.PoemPageDocument,
    "\n  query ReaderBook($slug: String!) {\n    book(slug: $slug) {\n      slug\n      title\n      year {\n        from\n        to\n        circa\n      }\n      cover {\n        dominantColor\n        urls {\n          desktopThumb\n        }\n      }\n      file {\n        url\n        format\n        status\n      }\n      contents {\n        novel {\n          title\n          year {\n            from\n            to\n            circa\n          }\n          artists {\n            name\n          }\n        }\n      }\n    }\n  }\n": types.ReaderBookDocument,
    "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        id\n        slug\n        title\n        description\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          slug\n          name\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n": types.SalonDocument,
    "\n  fragment SalonPainting on Painting {\n    id\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n": types.SalonPaintingFragmentDoc,
    "\n  fragment SalonTrack on MusicTrack {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n": types.SalonTrackFragmentDoc,
    "\n  fragment SalonPoem on Poem {\n    id\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n": types.SalonPoemFragmentDoc,
    "\n  query WorkStates($items: [WorkRefInput!]!) {\n    me {\n      id\n    }\n    workStates(items: $items) {\n      kind\n      id\n      likes\n      liked\n      favorited\n    }\n  }\n": types.WorkStatesDocument,
    "\n  mutation Like($item: WorkRefInput!) {\n    like(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": types.LikeDocument,
    "\n  mutation Unlike($item: WorkRefInput!) {\n    unlike(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": types.UnlikeDocument,
    "\n  mutation Favorite($item: WorkRefInput!) {\n    favorite(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": types.FavoriteDocument,
    "\n  mutation Unfavorite($item: WorkRefInput!) {\n    unfavorite(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n": types.UnfavoriteDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Me {\n    me {\n      id\n      name\n      email\n      emailVerified\n      country\n      avatar\n      hasPassword\n      providers\n    }\n  }\n"): typeof import('./graphql').MeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ArtistPage($slug: String!) {\n    artist(slug: $slug) {\n      id\n      slug\n      name\n      birthYear\n      deathYear\n      biography\n      professions {\n        slug\n        name\n      }\n      images {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n      paintings {\n        slug\n        name\n        medium\n        year {\n          from\n          to\n          circa\n        }\n        image {\n          dominantColor\n          ratio\n          urls {\n            desktopThumb\n            image\n          }\n        }\n      }\n      musicTracks {\n        ...SalonTrack\n      }\n      poems {\n        ...SalonPoem\n      }\n      novels {\n        slug\n        title\n        year {\n          from\n          to\n          circa\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').ArtistPageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Painting($slug: String!) {\n    painting(slug: $slug) {\n      ...SalonPainting\n      inventoryNumber\n      dimensions {\n        heightCm\n        widthCm\n      }\n      museum {\n        name\n      }\n      moods {\n        slug\n        name\n      }\n      styles {\n        slug\n        name\n      }\n      artists {\n        slug\n        birthYear\n        deathYear\n      }\n    }\n  }\n"): typeof import('./graphql').PaintingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Pairing($painting: String!) {\n    pairsWith(painting: $painting) {\n      mood {\n        slug\n        name\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        slug\n        title\n        artists {\n          name\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').PairingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Gallery($mood: String, $style: String, $first: Int!, $offset: Int!) {\n    gallery(mood: $mood, style: $style, first: $first, offset: $offset) {\n      total\n      featured {\n        ...SalonPainting\n      }\n      paintings {\n        ...SalonPainting\n      }\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      styles {\n        works\n        term {\n          slug\n          name\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').GalleryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Library($mood: String, $first: Int!) {\n    library(mood: $mood, first: $first) {\n      novelTotal\n      poemTotal\n      moods {\n        works\n        mood {\n          slug\n          name\n        }\n      }\n      novels {\n        slug\n        title\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          name\n        }\n        image {\n          dominantColor\n          ratio\n          urls {\n            desktopThumb\n          }\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      poems {\n        ...SalonPoem\n      }\n    }\n  }\n"): typeof import('./graphql').LibraryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Listening($mood: String, $composer: String) {\n    listening(mood: $mood, composer: $composer, first: 40) {\n      total\n      composers {\n        tracks\n        artist {\n          slug\n          name\n          images {\n            dominantColor\n            urls {\n              desktopThumb\n            }\n          }\n        }\n      }\n      moods {\n        tracks\n        mood {\n          slug\n          name\n        }\n      }\n      tracks {\n        ...SalonTrack\n      }\n    }\n  }\n"): typeof import('./graphql').ListeningDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PaintingFor($track: String!) {\n    paintingFor(track: $track) {\n      slug\n      name\n      artists {\n        name\n      }\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').PaintingForDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PoemPage($slug: String!) {\n    poem(slug: $slug) {\n      ...SalonPoem\n      description\n      moods {\n        slug\n        name\n      }\n    }\n  }\n"): typeof import('./graphql').PoemPageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ReaderBook($slug: String!) {\n    book(slug: $slug) {\n      slug\n      title\n      year {\n        from\n        to\n        circa\n      }\n      cover {\n        dominantColor\n        urls {\n          desktopThumb\n        }\n      }\n      file {\n        url\n        format\n        status\n      }\n      contents {\n        novel {\n          title\n          year {\n            from\n            to\n            circa\n          }\n          artists {\n            name\n          }\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').ReaderBookDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        id\n        slug\n        title\n        description\n        year {\n          from\n          to\n          circa\n        }\n        artists {\n          slug\n          name\n        }\n        books(language: \"en\") {\n          book {\n            slug\n            file {\n              format\n              status\n            }\n          }\n        }\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n"): typeof import('./graphql').SalonDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SalonPainting on Painting {\n    id\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n"): typeof import('./graphql').SalonPaintingFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SalonTrack on MusicTrack {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n"): typeof import('./graphql').SalonTrackFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment SalonPoem on Poem {\n    id\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n"): typeof import('./graphql').SalonPoemFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query WorkStates($items: [WorkRefInput!]!) {\n    me {\n      id\n    }\n    workStates(items: $items) {\n      kind\n      id\n      likes\n      liked\n      favorited\n    }\n  }\n"): typeof import('./graphql').WorkStatesDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Like($item: WorkRefInput!) {\n    like(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n"): typeof import('./graphql').LikeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Unlike($item: WorkRefInput!) {\n    unlike(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n"): typeof import('./graphql').UnlikeDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Favorite($item: WorkRefInput!) {\n    favorite(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n"): typeof import('./graphql').FavoriteDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Unfavorite($item: WorkRefInput!) {\n    unfavorite(item: $item) {\n      likes\n      liked\n      favorited\n    }\n  }\n"): typeof import('./graphql').UnfavoriteDocument;


export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}
