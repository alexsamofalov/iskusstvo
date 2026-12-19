import { Type } from '@nestjs/common';
import { Field, ObjectType } from '@nestjs/graphql';
import { PageInfo } from '../../../images/graphql/image.model.js';

/** The description of every catalog connection. */
export const NEWEST_FIRST = 'Newest first, cursor-based (Relay connection)';

/**
 * A Relay connection of `Node` (the pagination recipe from the Nest docs). `name` names the
 * GraphQL types: 'Artist' gives ArtistEdge here and, on the subclass, ArtistConnection:
 *
 *   @ObjectType({ description: NEWEST_FIRST })
 *   export class ArtistConnection extends Connection(ArtistModel, 'Artist') {}
 *
 * Build the value with toConnection() (catalog.args.ts).
 */
export function Connection<T>(Node: Type<T>, name: string) {
  @ObjectType(`${name}Edge`)
  class Edge {
    @Field()
    cursor: string;

    @Field(() => Node)
    node: T;
  }

  @ObjectType({ isAbstract: true })
  abstract class ConnectionType {
    @Field(() => [Edge])
    edges: Edge[];

    @Field(() => PageInfo)
    pageInfo: PageInfo;
  }
  return ConnectionType;
}
