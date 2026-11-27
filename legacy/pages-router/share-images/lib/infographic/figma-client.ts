/**
 * Figma API Client
 *
 * Handles parsing Figma URLs and fetching SVG exports via REST API.
 */

export interface FigmaUrlParts {
  fileKey: string;
  nodeId: string | null;
  fileName?: string;
}

/**
 * Parse a Figma URL to extract file key and node ID
 *
 * Supports formats:
 * - https://www.figma.com/design/ABC123/FileName?node-id=1-2
 * - https://www.figma.com/file/ABC123/FileName?node-id=1:2
 * - https://figma.com/design/ABC123/FileName?node-id=1-2&...
 */
export function parseFigmaUrl(url: string): FigmaUrlParts {
  try {
    const urlObj = new URL(url);

    // Extract file key from path
    // Path format: /design/FILE_KEY/NAME or /file/FILE_KEY/NAME
    const pathParts = urlObj.pathname.split('/').filter(Boolean);

    if (pathParts.length < 2 || !['design', 'file'].includes(pathParts[0])) {
      throw new Error('Invalid Figma URL format. Expected /design/ or /file/ in path.');
    }

    const fileKey = pathParts[1];
    const fileName = pathParts[2] ? decodeURIComponent(pathParts[2]) : undefined;

    // Extract node ID from query params
    // Figma uses both "node-id" and sometimes just shows it in URL
    let nodeId = urlObj.searchParams.get('node-id');

    // Figma encodes : as - in URLs, but API expects :
    // e.g., node-id=1-2 should become 1:2
    if (nodeId) {
      nodeId = nodeId.replace(/-/g, ':');
    }

    return {
      fileKey,
      nodeId,
      fileName,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Invalid Figma URL')) {
      throw error;
    }
    throw new Error(`Failed to parse Figma URL: ${url}`);
  }
}

/**
 * Fetch SVG content from Figma API
 *
 * Uses the Images endpoint to export a node as SVG
 */
export async function fetchSvgFromFigma(
  fileKey: string,
  nodeId: string
): Promise<string> {
  const token = process.env.FIGMA_ACCESS_TOKEN;

  if (!token) {
    throw new Error('FIGMA_ACCESS_TOKEN environment variable is not set');
  }

  // Step 1: Get the SVG export URL from Figma
  const encodedNodeId = encodeURIComponent(nodeId);
  const imagesUrl = `https://api.figma.com/v1/images/${fileKey}?ids=${encodedNodeId}&format=svg`;

  console.log('[figma-client] Fetching SVG URL from:', imagesUrl);

  const imagesResponse = await fetch(imagesUrl, {
    headers: {
      'X-Figma-Token': token,
    },
  });

  if (!imagesResponse.ok) {
    const errorText = await imagesResponse.text();
    console.error('[figma-client] Figma API error:', errorText);
    throw new Error(`Figma API error: ${imagesResponse.status} - ${errorText}`);
  }

  const imagesData = await imagesResponse.json();

  // Response format: { err: null, images: { "nodeId": "https://..." } }
  if (imagesData.err) {
    throw new Error(`Figma API error: ${imagesData.err}`);
  }

  const svgUrl = imagesData.images?.[nodeId];

  if (!svgUrl) {
    console.error('[figma-client] No SVG URL in response:', imagesData);
    throw new Error(`No SVG URL returned for node ${nodeId}. Check that the node ID is correct.`);
  }

  console.log('[figma-client] Got SVG URL, fetching content...');

  // Step 2: Fetch the actual SVG content
  const svgResponse = await fetch(svgUrl);

  if (!svgResponse.ok) {
    throw new Error(`Failed to fetch SVG content: ${svgResponse.status}`);
  }

  const svgContent = await svgResponse.text();

  console.log('[figma-client] Fetched SVG content, length:', svgContent.length);

  return svgContent;
}

/**
 * Get file metadata from Figma (useful for getting frame dimensions)
 */
export async function getFigmaFileInfo(fileKey: string, nodeId?: string) {
  const token = process.env.FIGMA_ACCESS_TOKEN;

  if (!token) {
    throw new Error('FIGMA_ACCESS_TOKEN environment variable is not set');
  }

  let url = `https://api.figma.com/v1/files/${fileKey}`;
  if (nodeId) {
    url += `?ids=${encodeURIComponent(nodeId)}`;
  }

  const response = await fetch(url, {
    headers: {
      'X-Figma-Token': token,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Figma API error: ${response.status} - ${errorText}`);
  }

  return response.json();
}

/**
 * Figma node structure from API
 */
interface FigmaNode {
  id: string;
  name: string;
  type: string;
  characters?: string; // For text nodes
  children?: FigmaNode[];
  absoluteBoundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  style?: {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number;
  };
}

/**
 * Extracted text field from Figma
 */
export interface FigmaTextField {
  name: string;
  nodeId: string;
  characters: string;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  style?: {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number;
  };
}

/**
 * Recursively find all text nodes in a Figma node tree
 */
function findTextNodes(node: FigmaNode, results: FigmaTextField[] = []): FigmaTextField[] {
  // Check if this node is a text node
  if (node.type === 'TEXT' && node.characters) {
    results.push({
      name: node.name,
      nodeId: node.id,
      characters: node.characters,
      bounds: node.absoluteBoundingBox || { x: 0, y: 0, width: 0, height: 0 },
      style: node.style,
    });
  }

  // Also check if a non-text node has a meaningful name (could be a frame wrapping text)
  // We'll still recurse into children to find the actual text

  // Recurse into children
  if (node.children) {
    for (const child of node.children) {
      findTextNodes(child, results);
    }
  }

  return results;
}

/**
 * Find text nodes by name pattern
 */
function findTextNodesByName(nodes: FigmaTextField[], pattern: string): FigmaTextField | undefined {
  // Exact match first
  let match = nodes.find(n => n.name.toLowerCase() === pattern.toLowerCase());
  if (match) return match;

  // Try with different separators
  const variations = [
    pattern,
    pattern.replace(/-/g, '_'),
    pattern.replace(/-/g, ' '),
    pattern.replace(/_/g, '-'),
    pattern.replace(/_/g, ' '),
  ];

  for (const variant of variations) {
    match = nodes.find(n => n.name.toLowerCase() === variant.toLowerCase());
    if (match) return match;
  }

  // Partial match (contains)
  match = nodes.find(n => n.name.toLowerCase().includes(pattern.toLowerCase()));
  return match;
}

/**
 * Get all text fields from a Figma frame
 */
export async function getFigmaTextFields(
  fileKey: string,
  nodeId: string
): Promise<{
  textFields: FigmaTextField[];
  frameBounds: { width: number; height: number };
}> {
  const token = process.env.FIGMA_ACCESS_TOKEN;

  if (!token) {
    throw new Error('FIGMA_ACCESS_TOKEN environment variable is not set');
  }

  // Fetch file with specific node
  const url = `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`;

  console.log('[figma-client] Fetching node structure from:', url);

  const response = await fetch(url, {
    headers: {
      'X-Figma-Token': token,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Figma API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  const nodeData = data.nodes?.[nodeId];

  if (!nodeData?.document) {
    throw new Error(`Node ${nodeId} not found in Figma file`);
  }

  const rootNode = nodeData.document as FigmaNode;
  const textFields = findTextNodes(rootNode);

  console.log('[figma-client] Found', textFields.length, 'text fields');
  console.log('[figma-client] Text field names:', textFields.map(t => t.name));

  const frameBounds = rootNode.absoluteBoundingBox || { width: 1920, height: 1080 };

  return {
    textFields,
    frameBounds: {
      width: frameBounds.width,
      height: frameBounds.height,
    },
  };
}

/**
 * Build replacements map from text fields and nominee data
 */
export function buildReplacementsFromTextFields(
  textFields: FigmaTextField[],
  data: {
    title?: string;
    subtitle?: string;
    nominees: Array<{ name: string; handle: string; votes: string }>;
    statsNominees?: string;
    statsVotes?: string;
    sourceUrl?: string;
  }
): Map<string, string> {
  const replacements = new Map<string, string>();

  // Title
  if (data.title) {
    const titleField = findTextNodesByName(textFields, 'title');
    if (titleField) {
      replacements.set(titleField.nodeId, data.title);
    }
  }

  // Subtitle
  if (data.subtitle) {
    const subtitleField = findTextNodesByName(textFields, 'subtitle') ||
                          findTextNodesByName(textFields, 'Paragraph');
    if (subtitleField) {
      replacements.set(subtitleField.nodeId, data.subtitle);
    }
  }

  // Stats
  if (data.statsNominees) {
    const field = findTextNodesByName(textFields, 'stats-nominees') ||
                  findTextNodesByName(textFields, 'stats_nominees') ||
                  findTextNodesByName(textFields, 'total-nominees');
    if (field) {
      replacements.set(field.nodeId, data.statsNominees);
    }
  }

  if (data.statsVotes) {
    const field = findTextNodesByName(textFields, 'stats-votes') ||
                  findTextNodesByName(textFields, 'stats_votes') ||
                  findTextNodesByName(textFields, 'total-votes');
    if (field) {
      replacements.set(field.nodeId, data.statsVotes);
    }
  }

  // Source URL
  if (data.sourceUrl) {
    const field = findTextNodesByName(textFields, 'source-url') ||
                  findTextNodesByName(textFields, 'source_url') ||
                  findTextNodesByName(textFields, 'Source');
    if (field) {
      replacements.set(field.nodeId, data.sourceUrl);
    }
  }

  // Nominees
  data.nominees.forEach((nominee, index) => {
    const n = index + 1;

    // Name
    const nameField = findTextNodesByName(textFields, `nominee-${n}-name`) ||
                      findTextNodesByName(textFields, `nominee_${n}_name`) ||
                      findTextNodesByName(textFields, `nominee${n}-name`);
    if (nameField) {
      replacements.set(nameField.nodeId, nominee.name);
    }

    // Handle
    const handleField = findTextNodesByName(textFields, `nominee-${n}-handle`) ||
                        findTextNodesByName(textFields, `nominee_${n}_handle`) ||
                        findTextNodesByName(textFields, `nominee${n}-handle`);
    if (handleField) {
      replacements.set(handleField.nodeId, nominee.handle);
    }

    // Votes
    const votesField = findTextNodesByName(textFields, `nominee-${n}-votes`) ||
                       findTextNodesByName(textFields, `nominee_${n}_votes`) ||
                       findTextNodesByName(textFields, `nominee${n}-votes`);
    if (votesField) {
      replacements.set(votesField.nodeId, nominee.votes);
    }
  });

  console.log('[figma-client] Built', replacements.size, 'replacements');

  return replacements;
}

/**
 * Build replacements map from text fields and topic data
 */
export function buildTopicReplacementsFromTextFields(
  textFields: FigmaTextField[],
  data: {
    title?: string;
    subtitle?: string;
    nomineeName?: string;
    topics: Array<{ title: string }>;
    sourceUrl?: string;
  }
): Map<string, string> {
  const replacements = new Map<string, string>();

  // Title
  if (data.title) {
    const titleField = findTextNodesByName(textFields, 'title');
    if (titleField) {
      replacements.set(titleField.nodeId, data.title);
    }
  }

  // Subtitle (podcast name)
  if (data.subtitle) {
    const subtitleField = findTextNodesByName(textFields, 'subtitle') ||
                          findTextNodesByName(textFields, 'PODCAST_NAME');
    if (subtitleField) {
      replacements.set(subtitleField.nodeId, data.subtitle);
    }
  }

  // Nominee name
  if (data.nomineeName) {
    const nameField = findTextNodesByName(textFields, 'nom-name') ||
                      findTextNodesByName(textFields, 'nom_name') ||
                      findTextNodesByName(textFields, 'nominee-name');
    if (nameField) {
      replacements.set(nameField.nodeId, data.nomineeName);
    }
  }

  // Source URL
  if (data.sourceUrl) {
    const field = findTextNodesByName(textFields, 'source-url') ||
                  findTextNodesByName(textFields, 'source_url') ||
                  findTextNodesByName(textFields, 'Source');
    if (field) {
      replacements.set(field.nodeId, data.sourceUrl);
    }
  }

  // Topics
  data.topics.forEach((topic, index) => {
    const n = index + 1;

    // Try topic-1, topic-2, etc pattern
    const topicField = findTextNodesByName(textFields, `topic-${n}`) ||
                       findTextNodesByName(textFields, `topic_${n}`) ||
                       findTextNodesByName(textFields, `topic${n}`);
    if (topicField) {
      replacements.set(topicField.nodeId, topic.title);
    }
  });

  console.log('[figma-client] Built', replacements.size, 'topic replacements');

  return replacements;
}

/**
 * Build image replacements for topics template
 */
export function buildTopicImageReplacements(
  imageNodes: Array<{ name: string }>,
  data: {
    nomineeAvatarUrl?: string;
    podcastImageUrl?: string;
  }
): Map<string, string> {
  const replacements = new Map<string, string>();

  if (data.nomineeAvatarUrl) {
    const avatarNode = imageNodes.find(n =>
      n.name.toLowerCase().includes('nom-avatar') ||
      n.name.toLowerCase().includes('nom_avatar') ||
      n.name.toLowerCase().includes('nominee-avatar')
    );
    if (avatarNode) {
      replacements.set(avatarNode.name, data.nomineeAvatarUrl);
    }
  }

  if (data.podcastImageUrl) {
    const podNode = imageNodes.find(n =>
      n.name.toLowerCase().includes('pod-image') ||
      n.name.toLowerCase().includes('pod_image') ||
      n.name.toLowerCase().includes('podcast-image')
    );
    if (podNode) {
      replacements.set(podNode.name, data.podcastImageUrl);
    }
  }

  console.log('[figma-client] Built', replacements.size, 'image replacements for topics');

  return replacements;
}

/**
 * Convenience function to fetch SVG from a full Figma URL
 */
export async function fetchSvgFromFigmaUrl(figmaUrl: string): Promise<{
  svg: string;
  fileKey: string;
  nodeId: string;
  fileName?: string;
}> {
  const { fileKey, nodeId, fileName } = parseFigmaUrl(figmaUrl);

  if (!nodeId) {
    throw new Error('Figma URL must include a node-id parameter. Select a frame in Figma and copy the link.');
  }

  const svg = await fetchSvgFromFigma(fileKey, nodeId);

  return {
    svg,
    fileKey,
    nodeId,
    fileName,
  };
}
