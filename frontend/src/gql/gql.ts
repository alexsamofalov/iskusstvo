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
    "\n  query RelatedPaintings($id: ID!, $first: Int!, $offset: Int!) {\n    related(item: { kind: PAINTING, id: $id }, first: $first, offset: $offset) {\n      item {\n        ... on Painting {\n          ...SalonPainting\n        }\n      }\n    }\n  }\n": typeof types.RelatedPaintingsDocument,
    "\n  query CollectionPicker($type: CollectionType!, $item: WorkRefInput!) {\n    me {\n      id\n      collections(type: $type) {\n        id\n        name\n        visibility\n        itemCount\n        has(item: $item)\n      }\n    }\n  }\n": typeof types.CollectionPickerDocument,
    "\n  query LikedToStartWith($kind: WorkKind) {\n    me {\n      likes(kind: $kind, first: 40) {\n        edges {\n          node {\n            kind\n            id\n            item {\n              __typename\n              ... on Painting {\n                name\n                image {\n                  dominantColor\n                  ratio\n                  urls {\n                    desktopThumb\n                    image\n                  }\n                }\n              }\n              ... on MusicTrack {\n                title\n              }\n              ... on Poem {\n                title\n              }\n              ... on Novel {\n                title\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n": typeof types.LikedToStartWithDocument,
    "\n  mutation CreateCollection($input: CreateCollectionInput!) {\n    createCollection(input: $input) {\n      id\n      name\n    }\n  }\n": typeof types.CreateCollectionDocument,
    "\n  mutation UpdateCollection($id: ID!, $input: UpdateCollectionInput!) {\n    updateCollection(id: $id, input: $input) {\n      id\n    }\n  }\n": typeof types.UpdateCollectionDocument,
    "\n  mutation DeleteCollection($id: ID!) {\n    deleteCollection(id: $id)\n  }\n": typeof types.DeleteCollectionDocument,
    "\n  mutation AddToCollection($id: ID!, $item: WorkRefInput!) {\n    addToCollection(id: $id, item: $item) {\n      id\n    }\n  }\n": typeof types.AddToCollectionDocument,
    "\n  mutation RemoveFromCollection($id: ID!, $item: WorkRefInput!) {\n    removeFromCollection(id: $id, item: $item) {\n      id\n    }\n  }\n": typeof types.RemoveFromCollectionDocument,
    "\n  query CollectionHas($id: ID!, $item: WorkRefInput!) {\n    collection(id: $id) {\n      has(item: $item)\n    }\n  }\n": typeof types.CollectionHasDocument,
    "\n  mutation MoveInCollection($id: ID!, $item: WorkRefInput!, $position: Int!) {\n    moveInCollection(id: $id, item: $item, position: $position) {\n      id\n    }\n  }\n": typeof types.MoveInCollectionDocument,
    "\n  mutation LikeCollection($id: ID!) {\n    likeCollection(id: $id) {\n      likes\n      liked\n    }\n  }\n": typeof types.LikeCollectionDocument,
    "\n  mutation UnlikeCollection($id: ID!) {\n    unlikeCollection(id: $id) {\n      likes\n      liked\n    }\n  }\n": typeof types.UnlikeCollectionDocument,
    "\n  query CollectionPage($id: ID!, $first: Int!, $kinds: [WorkKind!]) {\n    collection(id: $id) {\n      id\n      type\n      name\n      description\n      visibility\n      mine\n      likes\n      liked\n      itemCount\n      updatedAt\n      owner {\n        name\n        avatar\n      }\n      kindCounts {\n        kind\n        count\n      }\n      cover: items(first: 5, kind: PAINTING) {\n        kind\n        id\n        position\n        item {\n          ...WorkTile\n        }\n      }\n      items(first: $first, kinds: $kinds) {\n        ...CollectionEntry\n      }\n    }\n  }\n\n  fragment CollectionEntry on CollectionItem {\n    kind\n    id\n    position\n    item {\n      ...WorkTile\n    }\n  }\n": typeof types.CollectionPageDocument,
    "\n  query CollectionItems($id: ID!, $kinds: [WorkKind!], $first: Int!, $offset: Int!) {\n    collection(id: $id) {\n      items(kinds: $kinds, first: $first, offset: $offset) {\n        ...CollectionEntry\n      }\n    }\n  }\n": typeof types.CollectionItemsDocument,
    "\n  query MyCollections($type: CollectionType!) {\n    me {\n      id\n      collections(type: $type) {\n        ...CollectionCard\n      }\n    }\n  }\n\n  fragment CollectionCard on Collection {\n    id\n    type\n    name\n    visibility\n    itemCount\n    likes\n    updatedAt\n    items(first: 4, kind: PAINTING) {\n      kind\n      id\n      item {\n        ... on Painting {\n          name\n          image {\n            dominantColor\n            ratio\n            urls {\n              desktopThumb\n              image\n            }\n          }\n        }\n      }\n    }\n  }\n": typeof types.MyCollectionsDocument,
    "\n  query ForYou($after: String) {\n    forYou(after: $after) {\n      personal\n      next\n      items {\n        kind\n        id\n        related\n        item {\n          ...WorkTile\n        }\n      }\n    }\n  }\n": typeof types.ForYouDocument,
    "\n  query Gallery(\n    $mood: String\n    $style: String\n    $country: String\n    $century: Int\n    $first: Int!\n    $offset: Int!\n  ) {\n    gallery(\n      mood: $mood\n      style: $style\n      country: $country\n      century: $century\n      first: $first\n      offset: $offset\n    ) {\n      total\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      featured {\n        ...SalonPainting\n      }\n      paintings {\n        ...SalonPainting\n      }\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      styles {\n        works\n        term {\n          slug\n          name\n        }\n      }\n    }\n  }\n": typeof types.GalleryDocument,
    "\n  query Shelf(\n    $kind: WorkKind!\n    $mood: String\n    $country: String\n    $century: Int\n    $first: Int!\n    $offset: Int!\n  ) {\n    shelf(\n      kind: $kind\n      mood: $mood\n      country: $country\n      century: $century\n      first: $first\n      offset: $offset\n    ) {\n      total\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      novels {\n        ...ShelfNovel\n      }\n      poems {\n        ...SalonPoem\n      }\n    }\n  }\n\n  fragment ShelfNovel on Novel {\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n      }\n    }\n    books(language: \"en\") {\n      book {\n        slug\n        file {\n          format\n          status\n        }\n      }\n    }\n  }\n": typeof types.ShelfDocument,
    "\n  query Listening($mood: String, $composer: String, $country: String, $century: Int) {\n    listening(mood: $mood, composer: $composer, country: $country, century: $century, first: 40) {\n      total\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      composers {\n        tracks\n        artist {\n          slug\n          name\n          images {\n            dominantColor\n            urls {\n              desktopThumb\n            }\n          }\n        }\n      }\n      moods {\n        tracks\n        mood {\n          slug\n          name\n        }\n      }\n      tracks {\n        ...SalonTrack\n      }\n    }\n  }\n": typeof types.ListeningDocument,
    "\n  query PaintingFor($track: String!) {\n    paintingFor(track: $track) {\n      slug\n      name\n      artists {\n        name\n      }\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n": typeof types.PaintingForDocument,
    "\n  query PoemPage($slug: String!) {\n    poem(slug: $slug) {\n      ...SalonPoem\n      description\n      moods {\n        slug\n        name\n      }\n    }\n  }\n": typeof types.PoemPageDocument,
    "\n  query ReaderBook($slug: String!) {\n    book(slug: $slug) {\n      id\n      slug\n      title\n      year {\n        from\n        to\n        circa\n      }\n      cover {\n        dominantColor\n        urls {\n          desktopThumb\n        }\n      }\n      file {\n        url\n        format\n        status\n      }\n      contents {\n        novel {\n          title\n          year {\n            from\n            to\n            circa\n          }\n          artists {\n            name\n          }\n        }\n      }\n    }\n  }\n": typeof types.ReaderBookDocument,
    "\n  mutation SaveReadingPlace($input: ReadingPlaceInput!) {\n    saveReadingPlace(input: $input) {\n      finishedAt\n    }\n  }\n": typeof types.SaveReadingPlaceDocument,
    "\n  mutation MarkBookRead($bookId: ID!) {\n    markBookRead(bookId: $bookId) {\n      finishedAt\n    }\n  }\n": typeof types.MarkBookReadDocument,
    "\n  mutation MarkBookUnread($bookId: ID!) {\n    markBookUnread(bookId: $bookId) {\n      finishedAt\n    }\n  }\n": typeof types.MarkBookUnreadDocument,
    "\n  query ReadingPlace($bookId: ID!) {\n    me {\n      id\n    }\n    readingProgress(bookId: $bookId) {\n      chapter\n      at\n      updatedAt\n      finishedAt\n    }\n  }\n": typeof types.ReadingPlaceDocument,
    "\n  query YourReading($status: ReadingStatus!, $first: Int!) {\n    me {\n      reading(status: $status, first: $first) {\n        bookId\n        progress\n        minutesLeft\n        updatedAt\n        finishedAt\n        book {\n          slug\n          title\n          cover {\n            dominantColor\n            ratio\n            urls {\n              desktopThumb\n              image\n            }\n          }\n          contents {\n            novel {\n              title\n              artists {\n                name\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n": typeof types.YourReadingDocument,
    "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        ...SalonNovel\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n": typeof types.SalonDocument,
    "\n  query YourSaved($kind: WorkKind, $first: Int!, $favorites: Boolean!) {\n    me {\n      favorites(kind: $kind, first: $first) @include(if: $favorites) {\n        ...SavedWorks\n      }\n      likes(kind: $kind, first: $first) @skip(if: $favorites) {\n        ...SavedWorks\n      }\n    }\n  }\n\n  fragment SavedWorks on SavedWorkConnection {\n    edges {\n      node {\n        kind\n        id\n        item {\n          ...WorkTile\n        }\n      }\n    }\n    pageInfo {\n      hasNextPage\n    }\n  }\n": typeof types.YourSavedDocument,
    "\n  fragment SalonPainting on Painting {\n    id\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n": typeof types.SalonPaintingFragmentDoc,
    "\n  fragment SalonTrack on MusicTrack {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n": typeof types.SalonTrackFragmentDoc,
    "\n  fragment SalonPoem on Poem {\n    id\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n": typeof types.SalonPoemFragmentDoc,
    "\n  fragment SalonNovel on Novel {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    books(language: \"en\") {\n      book {\n        slug\n        file {\n          format\n          status\n        }\n      }\n    }\n  }\n": typeof types.SalonNovelFragmentDoc,
    "\n  fragment WorkTile on WorkItem {\n    __typename\n    ... on Painting {\n      ...SalonPainting\n    }\n    ... on MusicTrack {\n      ...SalonTrack\n    }\n    ... on Poem {\n      ...SalonPoem\n    }\n    ... on Novel {\n      ...SalonNovel\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n    ... on Artist {\n      id\n      slug\n      name\n      birthYear\n      deathYear\n      images {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n": typeof types.WorkTileFragmentDoc,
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
    "\n  query RelatedPaintings($id: ID!, $first: Int!, $offset: Int!) {\n    related(item: { kind: PAINTING, id: $id }, first: $first, offset: $offset) {\n      item {\n        ... on Painting {\n          ...SalonPainting\n        }\n      }\n    }\n  }\n": types.RelatedPaintingsDocument,
    "\n  query CollectionPicker($type: CollectionType!, $item: WorkRefInput!) {\n    me {\n      id\n      collections(type: $type) {\n        id\n        name\n        visibility\n        itemCount\n        has(item: $item)\n      }\n    }\n  }\n": types.CollectionPickerDocument,
    "\n  query LikedToStartWith($kind: WorkKind) {\n    me {\n      likes(kind: $kind, first: 40) {\n        edges {\n          node {\n            kind\n            id\n            item {\n              __typename\n              ... on Painting {\n                name\n                image {\n                  dominantColor\n                  ratio\n                  urls {\n                    desktopThumb\n                    image\n                  }\n                }\n              }\n              ... on MusicTrack {\n                title\n              }\n              ... on Poem {\n                title\n              }\n              ... on Novel {\n                title\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n": types.LikedToStartWithDocument,
    "\n  mutation CreateCollection($input: CreateCollectionInput!) {\n    createCollection(input: $input) {\n      id\n      name\n    }\n  }\n": types.CreateCollectionDocument,
    "\n  mutation UpdateCollection($id: ID!, $input: UpdateCollectionInput!) {\n    updateCollection(id: $id, input: $input) {\n      id\n    }\n  }\n": types.UpdateCollectionDocument,
    "\n  mutation DeleteCollection($id: ID!) {\n    deleteCollection(id: $id)\n  }\n": types.DeleteCollectionDocument,
    "\n  mutation AddToCollection($id: ID!, $item: WorkRefInput!) {\n    addToCollection(id: $id, item: $item) {\n      id\n    }\n  }\n": types.AddToCollectionDocument,
    "\n  mutation RemoveFromCollection($id: ID!, $item: WorkRefInput!) {\n    removeFromCollection(id: $id, item: $item) {\n      id\n    }\n  }\n": types.RemoveFromCollectionDocument,
    "\n  query CollectionHas($id: ID!, $item: WorkRefInput!) {\n    collection(id: $id) {\n      has(item: $item)\n    }\n  }\n": types.CollectionHasDocument,
    "\n  mutation MoveInCollection($id: ID!, $item: WorkRefInput!, $position: Int!) {\n    moveInCollection(id: $id, item: $item, position: $position) {\n      id\n    }\n  }\n": types.MoveInCollectionDocument,
    "\n  mutation LikeCollection($id: ID!) {\n    likeCollection(id: $id) {\n      likes\n      liked\n    }\n  }\n": types.LikeCollectionDocument,
    "\n  mutation UnlikeCollection($id: ID!) {\n    unlikeCollection(id: $id) {\n      likes\n      liked\n    }\n  }\n": types.UnlikeCollectionDocument,
    "\n  query CollectionPage($id: ID!, $first: Int!, $kinds: [WorkKind!]) {\n    collection(id: $id) {\n      id\n      type\n      name\n      description\n      visibility\n      mine\n      likes\n      liked\n      itemCount\n      updatedAt\n      owner {\n        name\n        avatar\n      }\n      kindCounts {\n        kind\n        count\n      }\n      cover: items(first: 5, kind: PAINTING) {\n        kind\n        id\n        position\n        item {\n          ...WorkTile\n        }\n      }\n      items(first: $first, kinds: $kinds) {\n        ...CollectionEntry\n      }\n    }\n  }\n\n  fragment CollectionEntry on CollectionItem {\n    kind\n    id\n    position\n    item {\n      ...WorkTile\n    }\n  }\n": types.CollectionPageDocument,
    "\n  query CollectionItems($id: ID!, $kinds: [WorkKind!], $first: Int!, $offset: Int!) {\n    collection(id: $id) {\n      items(kinds: $kinds, first: $first, offset: $offset) {\n        ...CollectionEntry\n      }\n    }\n  }\n": types.CollectionItemsDocument,
    "\n  query MyCollections($type: CollectionType!) {\n    me {\n      id\n      collections(type: $type) {\n        ...CollectionCard\n      }\n    }\n  }\n\n  fragment CollectionCard on Collection {\n    id\n    type\n    name\n    visibility\n    itemCount\n    likes\n    updatedAt\n    items(first: 4, kind: PAINTING) {\n      kind\n      id\n      item {\n        ... on Painting {\n          name\n          image {\n            dominantColor\n            ratio\n            urls {\n              desktopThumb\n              image\n            }\n          }\n        }\n      }\n    }\n  }\n": types.MyCollectionsDocument,
    "\n  query ForYou($after: String) {\n    forYou(after: $after) {\n      personal\n      next\n      items {\n        kind\n        id\n        related\n        item {\n          ...WorkTile\n        }\n      }\n    }\n  }\n": types.ForYouDocument,
    "\n  query Gallery(\n    $mood: String\n    $style: String\n    $country: String\n    $century: Int\n    $first: Int!\n    $offset: Int!\n  ) {\n    gallery(\n      mood: $mood\n      style: $style\n      country: $country\n      century: $century\n      first: $first\n      offset: $offset\n    ) {\n      total\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      featured {\n        ...SalonPainting\n      }\n      paintings {\n        ...SalonPainting\n      }\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      styles {\n        works\n        term {\n          slug\n          name\n        }\n      }\n    }\n  }\n": types.GalleryDocument,
    "\n  query Shelf(\n    $kind: WorkKind!\n    $mood: String\n    $country: String\n    $century: Int\n    $first: Int!\n    $offset: Int!\n  ) {\n    shelf(\n      kind: $kind\n      mood: $mood\n      country: $country\n      century: $century\n      first: $first\n      offset: $offset\n    ) {\n      total\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      novels {\n        ...ShelfNovel\n      }\n      poems {\n        ...SalonPoem\n      }\n    }\n  }\n\n  fragment ShelfNovel on Novel {\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n      }\n    }\n    books(language: \"en\") {\n      book {\n        slug\n        file {\n          format\n          status\n        }\n      }\n    }\n  }\n": types.ShelfDocument,
    "\n  query Listening($mood: String, $composer: String, $country: String, $century: Int) {\n    listening(mood: $mood, composer: $composer, country: $country, century: $century, first: 40) {\n      total\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      composers {\n        tracks\n        artist {\n          slug\n          name\n          images {\n            dominantColor\n            urls {\n              desktopThumb\n            }\n          }\n        }\n      }\n      moods {\n        tracks\n        mood {\n          slug\n          name\n        }\n      }\n      tracks {\n        ...SalonTrack\n      }\n    }\n  }\n": types.ListeningDocument,
    "\n  query PaintingFor($track: String!) {\n    paintingFor(track: $track) {\n      slug\n      name\n      artists {\n        name\n      }\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n": types.PaintingForDocument,
    "\n  query PoemPage($slug: String!) {\n    poem(slug: $slug) {\n      ...SalonPoem\n      description\n      moods {\n        slug\n        name\n      }\n    }\n  }\n": types.PoemPageDocument,
    "\n  query ReaderBook($slug: String!) {\n    book(slug: $slug) {\n      id\n      slug\n      title\n      year {\n        from\n        to\n        circa\n      }\n      cover {\n        dominantColor\n        urls {\n          desktopThumb\n        }\n      }\n      file {\n        url\n        format\n        status\n      }\n      contents {\n        novel {\n          title\n          year {\n            from\n            to\n            circa\n          }\n          artists {\n            name\n          }\n        }\n      }\n    }\n  }\n": types.ReaderBookDocument,
    "\n  mutation SaveReadingPlace($input: ReadingPlaceInput!) {\n    saveReadingPlace(input: $input) {\n      finishedAt\n    }\n  }\n": types.SaveReadingPlaceDocument,
    "\n  mutation MarkBookRead($bookId: ID!) {\n    markBookRead(bookId: $bookId) {\n      finishedAt\n    }\n  }\n": types.MarkBookReadDocument,
    "\n  mutation MarkBookUnread($bookId: ID!) {\n    markBookUnread(bookId: $bookId) {\n      finishedAt\n    }\n  }\n": types.MarkBookUnreadDocument,
    "\n  query ReadingPlace($bookId: ID!) {\n    me {\n      id\n    }\n    readingProgress(bookId: $bookId) {\n      chapter\n      at\n      updatedAt\n      finishedAt\n    }\n  }\n": types.ReadingPlaceDocument,
    "\n  query YourReading($status: ReadingStatus!, $first: Int!) {\n    me {\n      reading(status: $status, first: $first) {\n        bookId\n        progress\n        minutesLeft\n        updatedAt\n        finishedAt\n        book {\n          slug\n          title\n          cover {\n            dominantColor\n            ratio\n            urls {\n              desktopThumb\n              image\n            }\n          }\n          contents {\n            novel {\n              title\n              artists {\n                name\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n": types.YourReadingDocument,
    "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        ...SalonNovel\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n": types.SalonDocument,
    "\n  query YourSaved($kind: WorkKind, $first: Int!, $favorites: Boolean!) {\n    me {\n      favorites(kind: $kind, first: $first) @include(if: $favorites) {\n        ...SavedWorks\n      }\n      likes(kind: $kind, first: $first) @skip(if: $favorites) {\n        ...SavedWorks\n      }\n    }\n  }\n\n  fragment SavedWorks on SavedWorkConnection {\n    edges {\n      node {\n        kind\n        id\n        item {\n          ...WorkTile\n        }\n      }\n    }\n    pageInfo {\n      hasNextPage\n    }\n  }\n": types.YourSavedDocument,
    "\n  fragment SalonPainting on Painting {\n    id\n    slug\n    name\n    medium\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n        image\n      }\n    }\n  }\n": types.SalonPaintingFragmentDoc,
    "\n  fragment SalonTrack on MusicTrack {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    genres {\n      name\n    }\n    styles {\n      name\n    }\n    audio {\n      url\n      durationMs\n    }\n  }\n": types.SalonTrackFragmentDoc,
    "\n  fragment SalonPoem on Poem {\n    id\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    texts {\n      text\n      language {\n        code\n      }\n    }\n  }\n": types.SalonPoemFragmentDoc,
    "\n  fragment SalonNovel on Novel {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    books(language: \"en\") {\n      book {\n        slug\n        file {\n          format\n          status\n        }\n      }\n    }\n  }\n": types.SalonNovelFragmentDoc,
    "\n  fragment WorkTile on WorkItem {\n    __typename\n    ... on Painting {\n      ...SalonPainting\n    }\n    ... on MusicTrack {\n      ...SalonTrack\n    }\n    ... on Poem {\n      ...SalonPoem\n    }\n    ... on Novel {\n      ...SalonNovel\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n    ... on Artist {\n      id\n      slug\n      name\n      birthYear\n      deathYear\n      images {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n": types.WorkTileFragmentDoc,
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
export function graphql(source: "\n  query RelatedPaintings($id: ID!, $first: Int!, $offset: Int!) {\n    related(item: { kind: PAINTING, id: $id }, first: $first, offset: $offset) {\n      item {\n        ... on Painting {\n          ...SalonPainting\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').RelatedPaintingsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CollectionPicker($type: CollectionType!, $item: WorkRefInput!) {\n    me {\n      id\n      collections(type: $type) {\n        id\n        name\n        visibility\n        itemCount\n        has(item: $item)\n      }\n    }\n  }\n"): typeof import('./graphql').CollectionPickerDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query LikedToStartWith($kind: WorkKind) {\n    me {\n      likes(kind: $kind, first: 40) {\n        edges {\n          node {\n            kind\n            id\n            item {\n              __typename\n              ... on Painting {\n                name\n                image {\n                  dominantColor\n                  ratio\n                  urls {\n                    desktopThumb\n                    image\n                  }\n                }\n              }\n              ... on MusicTrack {\n                title\n              }\n              ... on Poem {\n                title\n              }\n              ... on Novel {\n                title\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').LikedToStartWithDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateCollection($input: CreateCollectionInput!) {\n    createCollection(input: $input) {\n      id\n      name\n    }\n  }\n"): typeof import('./graphql').CreateCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateCollection($id: ID!, $input: UpdateCollectionInput!) {\n    updateCollection(id: $id, input: $input) {\n      id\n    }\n  }\n"): typeof import('./graphql').UpdateCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteCollection($id: ID!) {\n    deleteCollection(id: $id)\n  }\n"): typeof import('./graphql').DeleteCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddToCollection($id: ID!, $item: WorkRefInput!) {\n    addToCollection(id: $id, item: $item) {\n      id\n    }\n  }\n"): typeof import('./graphql').AddToCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveFromCollection($id: ID!, $item: WorkRefInput!) {\n    removeFromCollection(id: $id, item: $item) {\n      id\n    }\n  }\n"): typeof import('./graphql').RemoveFromCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CollectionHas($id: ID!, $item: WorkRefInput!) {\n    collection(id: $id) {\n      has(item: $item)\n    }\n  }\n"): typeof import('./graphql').CollectionHasDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveInCollection($id: ID!, $item: WorkRefInput!, $position: Int!) {\n    moveInCollection(id: $id, item: $item, position: $position) {\n      id\n    }\n  }\n"): typeof import('./graphql').MoveInCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation LikeCollection($id: ID!) {\n    likeCollection(id: $id) {\n      likes\n      liked\n    }\n  }\n"): typeof import('./graphql').LikeCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UnlikeCollection($id: ID!) {\n    unlikeCollection(id: $id) {\n      likes\n      liked\n    }\n  }\n"): typeof import('./graphql').UnlikeCollectionDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CollectionPage($id: ID!, $first: Int!, $kinds: [WorkKind!]) {\n    collection(id: $id) {\n      id\n      type\n      name\n      description\n      visibility\n      mine\n      likes\n      liked\n      itemCount\n      updatedAt\n      owner {\n        name\n        avatar\n      }\n      kindCounts {\n        kind\n        count\n      }\n      cover: items(first: 5, kind: PAINTING) {\n        kind\n        id\n        position\n        item {\n          ...WorkTile\n        }\n      }\n      items(first: $first, kinds: $kinds) {\n        ...CollectionEntry\n      }\n    }\n  }\n\n  fragment CollectionEntry on CollectionItem {\n    kind\n    id\n    position\n    item {\n      ...WorkTile\n    }\n  }\n"): typeof import('./graphql').CollectionPageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query CollectionItems($id: ID!, $kinds: [WorkKind!], $first: Int!, $offset: Int!) {\n    collection(id: $id) {\n      items(kinds: $kinds, first: $first, offset: $offset) {\n        ...CollectionEntry\n      }\n    }\n  }\n"): typeof import('./graphql').CollectionItemsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyCollections($type: CollectionType!) {\n    me {\n      id\n      collections(type: $type) {\n        ...CollectionCard\n      }\n    }\n  }\n\n  fragment CollectionCard on Collection {\n    id\n    type\n    name\n    visibility\n    itemCount\n    likes\n    updatedAt\n    items(first: 4, kind: PAINTING) {\n      kind\n      id\n      item {\n        ... on Painting {\n          name\n          image {\n            dominantColor\n            ratio\n            urls {\n              desktopThumb\n              image\n            }\n          }\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').MyCollectionsDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ForYou($after: String) {\n    forYou(after: $after) {\n      personal\n      next\n      items {\n        kind\n        id\n        related\n        item {\n          ...WorkTile\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').ForYouDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Gallery(\n    $mood: String\n    $style: String\n    $country: String\n    $century: Int\n    $first: Int!\n    $offset: Int!\n  ) {\n    gallery(\n      mood: $mood\n      style: $style\n      country: $country\n      century: $century\n      first: $first\n      offset: $offset\n    ) {\n      total\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      featured {\n        ...SalonPainting\n      }\n      paintings {\n        ...SalonPainting\n      }\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      styles {\n        works\n        term {\n          slug\n          name\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').GalleryDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Shelf(\n    $kind: WorkKind!\n    $mood: String\n    $country: String\n    $century: Int\n    $first: Int!\n    $offset: Int!\n  ) {\n    shelf(\n      kind: $kind\n      mood: $mood\n      country: $country\n      century: $century\n      first: $first\n      offset: $offset\n    ) {\n      total\n      moods {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      novels {\n        ...ShelfNovel\n      }\n      poems {\n        ...SalonPoem\n      }\n    }\n  }\n\n  fragment ShelfNovel on Novel {\n    slug\n    title\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      name\n    }\n    image {\n      dominantColor\n      ratio\n      urls {\n        desktopThumb\n      }\n    }\n    books(language: \"en\") {\n      book {\n        slug\n        file {\n          format\n          status\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').ShelfDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Listening($mood: String, $composer: String, $country: String, $century: Int) {\n    listening(mood: $mood, composer: $composer, country: $country, century: $century, first: 40) {\n      total\n      countries {\n        works\n        term {\n          slug\n          name\n        }\n      }\n      centuries {\n        century\n        works\n      }\n      composers {\n        tracks\n        artist {\n          slug\n          name\n          images {\n            dominantColor\n            urls {\n              desktopThumb\n            }\n          }\n        }\n      }\n      moods {\n        tracks\n        mood {\n          slug\n          name\n        }\n      }\n      tracks {\n        ...SalonTrack\n      }\n    }\n  }\n"): typeof import('./graphql').ListeningDocument;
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
export function graphql(source: "\n  query ReaderBook($slug: String!) {\n    book(slug: $slug) {\n      id\n      slug\n      title\n      year {\n        from\n        to\n        circa\n      }\n      cover {\n        dominantColor\n        urls {\n          desktopThumb\n        }\n      }\n      file {\n        url\n        format\n        status\n      }\n      contents {\n        novel {\n          title\n          year {\n            from\n            to\n            circa\n          }\n          artists {\n            name\n          }\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').ReaderBookDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveReadingPlace($input: ReadingPlaceInput!) {\n    saveReadingPlace(input: $input) {\n      finishedAt\n    }\n  }\n"): typeof import('./graphql').SaveReadingPlaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkBookRead($bookId: ID!) {\n    markBookRead(bookId: $bookId) {\n      finishedAt\n    }\n  }\n"): typeof import('./graphql').MarkBookReadDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkBookUnread($bookId: ID!) {\n    markBookUnread(bookId: $bookId) {\n      finishedAt\n    }\n  }\n"): typeof import('./graphql').MarkBookUnreadDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ReadingPlace($bookId: ID!) {\n    me {\n      id\n    }\n    readingProgress(bookId: $bookId) {\n      chapter\n      at\n      updatedAt\n      finishedAt\n    }\n  }\n"): typeof import('./graphql').ReadingPlaceDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query YourReading($status: ReadingStatus!, $first: Int!) {\n    me {\n      reading(status: $status, first: $first) {\n        bookId\n        progress\n        minutesLeft\n        updatedAt\n        finishedAt\n        book {\n          slug\n          title\n          cover {\n            dominantColor\n            ratio\n            urls {\n              desktopThumb\n              image\n            }\n          }\n          contents {\n            novel {\n              title\n              artists {\n                name\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').YourReadingDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Salon($mood: String) {\n    salon(mood: $mood) {\n      date\n      mood {\n        slug\n        name\n      }\n      painting {\n        ...SalonPainting\n      }\n      track {\n        ...SalonTrack\n      }\n      poem {\n        ...SalonPoem\n      }\n      novel {\n        ...SalonNovel\n      }\n      dialogue {\n        ...SalonPainting\n      }\n      set {\n        painting {\n          ...SalonPainting\n        }\n        track {\n          ...SalonTrack\n        }\n        poem {\n          ...SalonPoem\n        }\n      }\n    }\n    moods {\n      slug\n      name\n    }\n  }\n"): typeof import('./graphql').SalonDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query YourSaved($kind: WorkKind, $first: Int!, $favorites: Boolean!) {\n    me {\n      favorites(kind: $kind, first: $first) @include(if: $favorites) {\n        ...SavedWorks\n      }\n      likes(kind: $kind, first: $first) @skip(if: $favorites) {\n        ...SavedWorks\n      }\n    }\n  }\n\n  fragment SavedWorks on SavedWorkConnection {\n    edges {\n      node {\n        kind\n        id\n        item {\n          ...WorkTile\n        }\n      }\n    }\n    pageInfo {\n      hasNextPage\n    }\n  }\n"): typeof import('./graphql').YourSavedDocument;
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
export function graphql(source: "\n  fragment SalonNovel on Novel {\n    id\n    slug\n    title\n    description\n    year {\n      from\n      to\n      circa\n    }\n    artists {\n      slug\n      name\n    }\n    books(language: \"en\") {\n      book {\n        slug\n        file {\n          format\n          status\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').SalonNovelFragmentDoc;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment WorkTile on WorkItem {\n    __typename\n    ... on Painting {\n      ...SalonPainting\n    }\n    ... on MusicTrack {\n      ...SalonTrack\n    }\n    ... on Poem {\n      ...SalonPoem\n    }\n    ... on Novel {\n      ...SalonNovel\n      image {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n    ... on Artist {\n      id\n      slug\n      name\n      birthYear\n      deathYear\n      images {\n        dominantColor\n        ratio\n        urls {\n          desktopThumb\n          image\n        }\n      }\n    }\n  }\n"): typeof import('./graphql').WorkTileFragmentDoc;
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
