import CollectionDetails from '@app/components/CollectionDetails';
import { parseTmdbId } from '@app/utils/parseTmdbId';
import { getHostAndPort } from '@app/utils/urlHelper';
import type { Collection } from '@server/models/Collection';
import axios from 'axios';
import type { GetServerSideProps, NextPage } from 'next';

interface CollectionPageProps {
  collection?: Collection;
}

const CollectionPage: NextPage<CollectionPageProps> = ({ collection }) => {
  return <CollectionDetails collection={collection} />;
};

export const getServerSideProps: GetServerSideProps<
  CollectionPageProps
> = async (ctx) => {
  const collectionId = parseTmdbId(ctx.params?.collectionId);
  if (collectionId === undefined) {
    return { notFound: true };
  }

  const response = await axios.get<Collection>(
    `http://${getHostAndPort()}/api/v1/collection/${collectionId}`,
    {
      maxRedirects: 0,
      headers: ctx.req?.headers?.cookie
        ? { cookie: ctx.req.headers.cookie }
        : undefined,
    }
  );

  return {
    props: {
      collection: response.data,
    },
  };
};

export default CollectionPage;
