/**
 * Pagination helper for Mongoose queries.
 *
 * Usage:
 *   import { paginate, getPaginationParams } from '../utils/pagination.js';
 *
 *   const { page, limit, skip } = getPaginationParams(req.query);
 *   const result = await paginate(Model.find({ status: 'Active' }), { page, limit });
 *   res.json(result);
 */

/**
 * Extract and validate pagination parameters from the query string.
 * @param {object} query  req.query
 * @param {object} [defaults]
 * @param {number} [defaults.page=1]
 * @param {number} [defaults.limit=20]
 * @param {number} [defaults.maxLimit=100]
 * @returns {{ page: number, limit: number, skip: number }}
 */
export const getPaginationParams = (query, defaults = {}) => {
  const { page: defaultPage = 1, limit: defaultLimit = 20, maxLimit = 100 } = defaults;

  let page = parseInt(query.page, 10);
  if (Number.isNaN(page) || page < 1) page = defaultPage;

  let limit = parseInt(query.limit, 10);
  if (Number.isNaN(limit) || limit < 1) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;

  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

/**
 * Execute a Mongoose query with pagination and return a standard envelope.
 * @param {import('mongoose').Query} query  A Mongoose query (NOT yet awaited)
 * @param {object} opts
 * @param {number} opts.page
 * @param {number} opts.limit
 * @returns {Promise<{ data: Array, pagination: { page, limit, total, totalPages } }>}
 */
export const paginate = async (query, { page, limit }) => {
  // Clone the query to count total documents without affecting the original.
  const countQuery = query.model.find(query.getFilter());
  const total = await countQuery.countDocuments();

  const skip = (page - 1) * limit;
  const data = await query.skip(skip).limit(limit);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};
